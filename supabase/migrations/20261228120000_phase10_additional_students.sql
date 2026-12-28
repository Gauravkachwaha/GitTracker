-- Phase 10: additional mentoring students.
-- Organization assignment remains the source of truth for organization students.
-- Additional students are a separate manual relationship. History is kept when
-- a relationship is removed. Additional membership does not grant organization
-- pull request review permissions.

CREATE TABLE public.mentor_additional_students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mentor_id uuid NOT NULL REFERENCES public.mentors (id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students (id) ON DELETE RESTRICT,
  added_at timestamptz NOT NULL DEFAULT now(),
  added_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  is_active boolean NOT NULL DEFAULT true,
  removed_at timestamptz,
  removed_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mentor_additional_students_removed_matches_active CHECK (
    (is_active AND removed_at IS NULL AND removed_by IS NULL)
    OR (NOT is_active AND removed_at IS NOT NULL)
  ),
  CONSTRAINT mentor_additional_students_removed_after_added CHECK (
    removed_at IS NULL OR removed_at >= added_at
  )
);

COMMENT ON TABLE public.mentor_additional_students IS
  'Manual mentor-student mentoring relationships. Organization membership stays in mentor_organization_students.';

CREATE UNIQUE INDEX mentor_additional_students_one_active_per_mentor_student
  ON public.mentor_additional_students (mentor_id, student_id)
  WHERE is_active;

CREATE INDEX mentor_additional_students_mentor_id_idx
  ON public.mentor_additional_students (mentor_id, is_active, added_at DESC);

CREATE INDEX mentor_additional_students_student_id_idx
  ON public.mentor_additional_students (student_id, is_active);

CREATE TRIGGER mentor_additional_students_set_updated_at
BEFORE UPDATE ON public.mentor_additional_students
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.mentor_additional_students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mentor_additional_students FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.mentor_additional_students FROM anon, authenticated, PUBLIC;
GRANT SELECT ON TABLE public.mentor_additional_students TO authenticated;

CREATE POLICY mentor_additional_students_admin_select
ON public.mentor_additional_students FOR SELECT TO authenticated
USING ((SELECT public.is_admin()));

CREATE POLICY mentor_additional_students_mentor_select
ON public.mentor_additional_students FOR SELECT TO authenticated
USING (mentor_id = (SELECT public.current_mentor_id()));

CREATE OR REPLACE FUNCTION public.mentor_has_additional_student(
  p_mentor_id uuid,
  p_student_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT p_mentor_id IS NOT NULL
    AND p_student_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.mentor_additional_students
      WHERE mentor_additional_students.mentor_id = p_mentor_id
        AND mentor_additional_students.student_id = p_student_id
        AND mentor_additional_students.is_active = true
    );
$$;

CREATE OR REPLACE FUNCTION public.is_additional_student(p_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT public.mentor_has_additional_student(
    (SELECT public.current_mentor_id()),
    p_student_id
  );
$$;

CREATE OR REPLACE FUNCTION public.is_mentor_student(p_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT (SELECT public.is_assigned_student(p_student_id))
    OR (SELECT public.is_additional_student(p_student_id));
$$;

COMMENT ON FUNCTION public.is_additional_student(uuid) IS
  'True when the signed-in mentor has an active additional mentoring relationship with the student.';

COMMENT ON FUNCTION public.is_mentor_student(uuid) IS
  'True when the student is an organization student or an additional student of the signed-in mentor.';

REVOKE ALL ON FUNCTION public.mentor_has_additional_student(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_additional_student(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_mentor_student(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mentor_has_additional_student(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_additional_student(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_mentor_student(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.add_mentor_additional_students(p_student_ids uuid[])
RETURNS SETOF public.mentor_additional_students
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  mentor uuid;
  student uuid;
  student_active boolean;
  inserted public.mentor_additional_students;
BEGIN
  mentor := (SELECT public.current_mentor_id());
  IF mentor IS NULL THEN
    RAISE EXCEPTION 'Only an active mentor can add additional students';
  END IF;
  IF p_student_ids IS NULL OR array_length(p_student_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'Select at least one student';
  END IF;

  FOREACH student IN ARRAY p_student_ids LOOP
    SELECT students.is_active INTO student_active
    FROM public.students
    WHERE students.id = student;

    IF student_active IS NULL THEN
      RAISE EXCEPTION 'Student was not found';
    END IF;
    IF NOT student_active THEN
      RAISE EXCEPTION 'Inactive students cannot be added';
    END IF;
    IF (SELECT public.is_assigned_student(student)) THEN
      RAISE EXCEPTION 'Student already has access through an assigned organization';
    END IF;
    IF (SELECT public.is_additional_student(student)) THEN
      RAISE EXCEPTION 'Student is already an additional student';
    END IF;

    INSERT INTO public.mentor_additional_students (
      mentor_id,
      student_id,
      added_by
    ) VALUES (
      mentor,
      student,
      (SELECT auth.uid())
    )
    RETURNING * INTO inserted;

    RETURN NEXT inserted;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_mentor_additional_student(p_student_id uuid)
RETURNS public.mentor_additional_students
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  mentor uuid;
  updated public.mentor_additional_students;
BEGIN
  mentor := (SELECT public.current_mentor_id());
  IF mentor IS NULL THEN
    RAISE EXCEPTION 'Only an active mentor can remove additional students';
  END IF;

  UPDATE public.mentor_additional_students
  SET
    is_active = false,
    removed_at = now(),
    removed_by = (SELECT auth.uid())
  WHERE mentor_id = mentor
    AND student_id = p_student_id
    AND is_active = true
  RETURNING * INTO updated;

  IF updated.id IS NULL THEN
    RAISE EXCEPTION 'Additional student relationship was not found';
  END IF;

  RETURN updated;
END;
$$;

REVOKE ALL ON FUNCTION public.add_mentor_additional_students(uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.remove_mentor_additional_student(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.add_mentor_additional_students(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_mentor_additional_student(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.enforce_mentor_student_record_identity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_by = (SELECT auth.uid());
    IF NEW.created_by IS NULL THEN
      RAISE EXCEPTION 'A signed-in user is required to create mentoring records';
    END IF;
    IF NEW.organization_id IS NULL
      AND NOT public.mentor_has_additional_student(NEW.mentor_id, NEW.student_id) THEN
      RAISE EXCEPTION 'Mentoring records require an organization';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.mentor_id <> OLD.mentor_id
      OR NEW.student_id <> OLD.student_id
      OR NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
      RAISE EXCEPTION 'Mentoring record identity cannot be changed';
    END IF;
    IF NEW.created_by IS DISTINCT FROM OLD.created_by AND NEW.created_by IS NOT NULL THEN
      RAISE EXCEPTION 'Mentoring record identity cannot be changed';
    END IF;
  END IF;

  IF TG_TABLE_NAME = 'mentor_student_notes' THEN
    NEW.title = NULLIF(btrim(COALESCE(NEW.title, '')), '');
    NEW.content = btrim(NEW.content);
  ELSIF TG_TABLE_NAME = 'mentor_student_goals' THEN
    NEW.title = btrim(NEW.title);
    NEW.description = NULLIF(btrim(COALESCE(NEW.description, '')), '');
    IF NEW.status = 'completed' THEN
      IF TG_OP = 'UPDATE' AND OLD.status = 'completed' AND OLD.completed_at IS NOT NULL THEN
        NEW.completed_at = OLD.completed_at;
      ELSE
        NEW.completed_at = COALESCE(NEW.completed_at, now());
      END IF;
    ELSE
      NEW.completed_at = NULL;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP POLICY IF EXISTS mentor_student_notes_mentor_insert ON public.mentor_student_notes;
DROP POLICY IF EXISTS mentor_student_notes_mentor_update ON public.mentor_student_notes;
DROP POLICY IF EXISTS mentor_student_notes_mentor_delete ON public.mentor_student_notes;
DROP POLICY IF EXISTS mentor_student_goals_mentor_insert ON public.mentor_student_goals;
DROP POLICY IF EXISTS mentor_student_goals_mentor_update ON public.mentor_student_goals;
DROP POLICY IF EXISTS mentor_student_goals_mentor_delete ON public.mentor_student_goals;

CREATE POLICY mentor_student_notes_mentor_insert
ON public.mentor_student_notes FOR INSERT TO authenticated
WITH CHECK (
  mentor_id = (SELECT public.current_mentor_id())
  AND (
    (
      organization_id IS NOT NULL
      AND (SELECT public.is_mentor_organization_student(student_id, organization_id))
    )
    OR (
      (SELECT public.is_additional_student(student_id))
      AND (
        organization_id IS NULL
        OR (SELECT public.student_has_organization_activity(student_id, organization_id))
      )
    )
  )
);

CREATE POLICY mentor_student_notes_mentor_update
ON public.mentor_student_notes FOR UPDATE TO authenticated
USING (
  mentor_id = (SELECT public.current_mentor_id())
  AND (
    organization_id IS NULL
    OR (SELECT public.is_mentor_organization_student(student_id, organization_id))
    OR (
      (SELECT public.is_additional_student(student_id))
      AND (SELECT public.student_has_organization_activity(student_id, organization_id))
    )
  )
)
WITH CHECK (
  mentor_id = (SELECT public.current_mentor_id())
  AND (
    organization_id IS NULL
    OR (SELECT public.is_mentor_organization_student(student_id, organization_id))
    OR (
      (SELECT public.is_additional_student(student_id))
      AND (SELECT public.student_has_organization_activity(student_id, organization_id))
    )
  )
);

CREATE POLICY mentor_student_notes_mentor_delete
ON public.mentor_student_notes FOR DELETE TO authenticated
USING (
  mentor_id = (SELECT public.current_mentor_id())
  AND (
    organization_id IS NULL
    OR (SELECT public.is_mentor_organization_student(student_id, organization_id))
    OR (
      (SELECT public.is_additional_student(student_id))
      AND (SELECT public.student_has_organization_activity(student_id, organization_id))
    )
  )
);

CREATE POLICY mentor_student_goals_mentor_insert
ON public.mentor_student_goals FOR INSERT TO authenticated
WITH CHECK (
  mentor_id = (SELECT public.current_mentor_id())
  AND (
    (
      organization_id IS NOT NULL
      AND (SELECT public.is_mentor_organization_student(student_id, organization_id))
    )
    OR (
      (SELECT public.is_additional_student(student_id))
      AND (
        organization_id IS NULL
        OR (SELECT public.student_has_organization_activity(student_id, organization_id))
      )
    )
  )
);

CREATE POLICY mentor_student_goals_mentor_update
ON public.mentor_student_goals FOR UPDATE TO authenticated
USING (
  mentor_id = (SELECT public.current_mentor_id())
  AND (
    organization_id IS NULL
    OR (SELECT public.is_mentor_organization_student(student_id, organization_id))
    OR (
      (SELECT public.is_additional_student(student_id))
      AND (SELECT public.student_has_organization_activity(student_id, organization_id))
    )
  )
)
WITH CHECK (
  mentor_id = (SELECT public.current_mentor_id())
  AND (
    organization_id IS NULL
    OR (SELECT public.is_mentor_organization_student(student_id, organization_id))
    OR (
      (SELECT public.is_additional_student(student_id))
      AND (SELECT public.student_has_organization_activity(student_id, organization_id))
    )
  )
);

CREATE POLICY mentor_student_goals_mentor_delete
ON public.mentor_student_goals FOR DELETE TO authenticated
USING (
  mentor_id = (SELECT public.current_mentor_id())
  AND (
    organization_id IS NULL
    OR (SELECT public.is_mentor_organization_student(student_id, organization_id))
    OR (
      (SELECT public.is_additional_student(student_id))
      AND (SELECT public.student_has_organization_activity(student_id, organization_id))
    )
  )
);

CREATE OR REPLACE FUNCTION public.require_mentor_meeting_write(
  p_student_id uuid,
  p_organization_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  mentor uuid;
BEGIN
  mentor := (SELECT public.current_mentor_id());
  IF mentor IS NULL THEN
    RAISE EXCEPTION 'Only an active mentor can manage meetings';
  END IF;

  IF p_student_id IS NULL THEN
    RAISE EXCEPTION 'Student is outside this mentor organization scope';
  END IF;

  IF p_organization_id IS NULL THEN
    IF NOT (SELECT public.is_mentor_student(p_student_id)) THEN
      RAISE EXCEPTION 'Student is outside this mentor organization scope';
    END IF;
    RETURN mentor;
  END IF;

  IF (SELECT public.is_mentor_organization_student(p_student_id, p_organization_id)) THEN
    RETURN mentor;
  END IF;

  IF (SELECT public.is_additional_student(p_student_id))
    AND (SELECT public.student_has_organization_activity(p_student_id, p_organization_id)) THEN
    RETURN mentor;
  END IF;

  IF NOT (SELECT public.mentor_has_organization(p_organization_id)) THEN
    RAISE EXCEPTION 'Meeting organization is not assigned to this mentor';
  END IF;

  RAISE EXCEPTION 'Student is outside this mentor organization scope';
END;
$$;

COMMENT ON COLUMN public.mentor_meetings.organization_id IS
  'Organization context for this meeting. Null means All orgs for an organization student, or no organization for an additional student.';
