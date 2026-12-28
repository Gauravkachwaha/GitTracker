-- Keep additional-student history when organization membership changes.
-- Current organization students stay visible through assigned organizations only.
-- Students with mentoring history who are no longer organization students are
-- added as additional students so that history remains reachable.

CREATE OR REPLACE FUNCTION public.mentor_has_organization_student(
  p_mentor_id uuid,
  p_student_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_mentor_id IS NOT NULL
    AND p_student_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.mentor_organizations
      WHERE mentor_organizations.mentor_id = p_mentor_id
        AND mentor_organizations.is_active = true
        AND public.student_has_organization_activity(
          p_student_id,
          mentor_organizations.organization_id
        )
    );
$$;

COMMENT ON FUNCTION public.mentor_has_organization_student(uuid, uuid) IS
  'True when the student currently has qualifying activity in an organization assigned to the mentor.';

CREATE OR REPLACE FUNCTION public.mentor_has_student_history(
  p_mentor_id uuid,
  p_student_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_mentor_id IS NOT NULL
    AND p_student_id IS NOT NULL
    AND (
      EXISTS (
        SELECT 1
        FROM public.mentor_student_notes
        WHERE mentor_student_notes.mentor_id = p_mentor_id
          AND mentor_student_notes.student_id = p_student_id
      )
      OR EXISTS (
        SELECT 1
        FROM public.mentor_student_goals
        WHERE mentor_student_goals.mentor_id = p_mentor_id
          AND mentor_student_goals.student_id = p_student_id
      )
      OR EXISTS (
        SELECT 1
        FROM public.mentor_meetings
        WHERE mentor_meetings.mentor_id = p_mentor_id
          AND mentor_meetings.student_id = p_student_id
      )
      OR EXISTS (
        SELECT 1
        FROM public.mentor_pr_reviews
        WHERE mentor_pr_reviews.mentor_id = p_mentor_id
          AND mentor_pr_reviews.student_id = p_student_id
      )
    );
$$;

COMMENT ON FUNCTION public.mentor_has_student_history(uuid, uuid) IS
  'True when the mentor already has notes, goals, meetings, or pull request reviews for the student.';

CREATE OR REPLACE FUNCTION public.promote_mentor_history_to_additional_students(
  p_mentor_id uuid,
  p_restore_removed boolean DEFAULT false
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  student uuid;
BEGIN
  IF p_mentor_id IS NULL THEN
    RETURN;
  END IF;

  FOR student IN
    SELECT students.id
    FROM public.students
    WHERE students.is_active = true
      AND public.mentor_has_student_history(p_mentor_id, students.id)
      AND NOT public.mentor_has_organization_student(p_mentor_id, students.id)
      AND NOT EXISTS (
        SELECT 1
        FROM public.mentor_additional_students
        WHERE mentor_additional_students.mentor_id = p_mentor_id
          AND mentor_additional_students.student_id = students.id
          AND mentor_additional_students.is_active = true
      )
      AND (
        p_restore_removed
        OR NOT EXISTS (
          SELECT 1
          FROM public.mentor_additional_students
          WHERE mentor_additional_students.mentor_id = p_mentor_id
            AND mentor_additional_students.student_id = students.id
        )
      )
  LOOP
    INSERT INTO public.mentor_additional_students (
      mentor_id,
      student_id,
      added_by
    ) VALUES (
      p_mentor_id,
      student,
      (SELECT auth.uid())
    );
  END LOOP;
END;
$$;

COMMENT ON FUNCTION public.promote_mentor_history_to_additional_students(uuid, boolean) IS
  'Adds additional-student rows for students with mentoring history who are no longer organization students.';

CREATE OR REPLACE FUNCTION public.reconcile_mentor_additional_students(
  p_mentor_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  mentor uuid;
BEGIN
  IF (SELECT public.is_admin()) THEN
    IF p_mentor_id IS NULL THEN
      RAISE EXCEPTION 'Mentor is required';
    END IF;
    mentor := p_mentor_id;
  ELSIF (SELECT public.current_mentor_id()) IS NOT NULL THEN
    mentor := (SELECT public.current_mentor_id());
    IF p_mentor_id IS NOT NULL AND p_mentor_id <> mentor THEN
      RAISE EXCEPTION 'Mentors can only reconcile their own additional students';
    END IF;
  ELSE
    RAISE EXCEPTION 'Only an administrator or active mentor can reconcile additional students';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.mentors WHERE id = mentor) THEN
    RAISE EXCEPTION 'Mentor not found';
  END IF;

  PERFORM public.promote_mentor_history_to_additional_students(mentor, false);
END;
$$;

COMMENT ON FUNCTION public.reconcile_mentor_additional_students(uuid) IS
  'Adds missing additional-student rows for mentoring history that is no longer covered by organization membership.';

REVOKE ALL ON FUNCTION public.mentor_has_organization_student(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mentor_has_student_history(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.promote_mentor_history_to_additional_students(uuid, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reconcile_mentor_additional_students(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reconcile_mentor_additional_students(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.assign_organization_to_mentor(
  p_organization_id uuid,
  p_mentor_id uuid
)
RETURNS public.mentor_organizations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  mentor_active boolean;
  organization_exists boolean;
  current_row public.mentor_organizations;
  previous_mentor uuid;
  inserted public.mentor_organizations;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.admins
    WHERE user_id = (SELECT auth.uid())
      AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Only administrators can assign organizations to mentors';
  END IF;

  SELECT is_active INTO mentor_active
  FROM public.mentors
  WHERE id = p_mentor_id;

  IF mentor_active IS NULL THEN
    RAISE EXCEPTION 'Mentor not found';
  END IF;

  IF mentor_active IS NOT TRUE THEN
    RAISE EXCEPTION 'Organizations can only be assigned to an active mentor';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.gsoc_organizations WHERE id = p_organization_id
  ) INTO organization_exists;

  IF NOT organization_exists THEN
    RAISE EXCEPTION 'Organization not found';
  END IF;

  SELECT * INTO current_row
  FROM public.mentor_organizations
  WHERE organization_id = p_organization_id
    AND is_active = true
  FOR UPDATE;

  IF current_row.id IS NOT NULL AND current_row.mentor_id = p_mentor_id THEN
    RETURN current_row;
  END IF;

  IF current_row.id IS NOT NULL THEN
    previous_mentor := current_row.mentor_id;
    UPDATE public.mentor_organizations
    SET is_active = false,
        unassigned_at = now(),
        unassigned_by = (SELECT auth.uid())
    WHERE id = current_row.id;
  END IF;

  INSERT INTO public.mentor_organizations (mentor_id, organization_id, assigned_by)
  VALUES (p_mentor_id, p_organization_id, (SELECT auth.uid()))
  RETURNING * INTO inserted;

  IF previous_mentor IS NOT NULL THEN
    PERFORM public.promote_mentor_history_to_additional_students(previous_mentor, true);
  END IF;

  RETURN inserted;
END;
$$;

CREATE OR REPLACE FUNCTION public.unassign_organization_from_mentor(
  p_organization_id uuid
)
RETURNS public.mentor_organizations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_row public.mentor_organizations;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.admins
    WHERE user_id = (SELECT auth.uid())
      AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Only administrators can remove organization assignments';
  END IF;

  SELECT * INTO current_row
  FROM public.mentor_organizations
  WHERE organization_id = p_organization_id
    AND is_active = true
  FOR UPDATE;

  IF current_row.id IS NULL THEN
    RAISE EXCEPTION 'Organization does not have an active mentor assignment';
  END IF;

  UPDATE public.mentor_organizations
  SET is_active = false,
      unassigned_at = now(),
      unassigned_by = (SELECT auth.uid())
  WHERE id = current_row.id
  RETURNING * INTO current_row;

  PERFORM public.promote_mentor_history_to_additional_students(current_row.mentor_id, true);

  RETURN current_row;
END;
$$;
