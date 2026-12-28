-- Allow a mentor meeting to cover every assigned organization for a student.
-- A null organization_id means All orgs. Mapped organization meetings stay unchanged.

ALTER TABLE public.mentor_meetings
  ALTER COLUMN organization_id DROP NOT NULL;

COMMENT ON COLUMN public.mentor_meetings.organization_id IS
  'Assigned organization for this meeting. Null means the meeting covers all of the mentor''s organizations for the student.';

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

  IF p_organization_id IS NULL THEN
    IF p_student_id IS NULL OR NOT (SELECT public.is_assigned_student(p_student_id)) THEN
      RAISE EXCEPTION 'Student is outside this mentor organization scope';
    END IF;
    RETURN mentor;
  END IF;

  IF NOT (SELECT public.mentor_has_organization(p_organization_id)) THEN
    RAISE EXCEPTION 'Meeting organization is not assigned to this mentor';
  END IF;
  IF p_student_id IS NULL
    OR NOT (SELECT public.is_mentor_organization_student(p_student_id, p_organization_id)) THEN
    RAISE EXCEPTION 'Student is outside this mentor organization scope';
  END IF;
  RETURN mentor;
END;
$$;
