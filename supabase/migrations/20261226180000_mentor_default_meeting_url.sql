-- Mentor master Meet link. Mentors cannot update their own mentors row, so
-- writes go through a SECURITY DEFINER RPC. New meetings use this URL when
-- none is supplied. Existing meetings keep a saved URL unless it is empty.

ALTER TABLE public.mentors
  ADD COLUMN default_meeting_url text;

ALTER TABLE public.mentors
  ADD CONSTRAINT mentors_default_meeting_url_length CHECK (
    default_meeting_url IS NULL
    OR char_length(btrim(default_meeting_url)) BETWEEN 1 AND 2000
  );

COMMENT ON COLUMN public.mentors.default_meeting_url IS
  'Reusable Google Meet URL used as the default for this mentor''s meetings.';

CREATE OR REPLACE FUNCTION public.set_mentor_default_meeting_url(
  p_meeting_url text DEFAULT NULL
)
RETURNS public.mentors
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  mentor uuid;
  cleaned text;
  updated public.mentors;
BEGIN
  mentor := (SELECT public.current_mentor_id());
  IF mentor IS NULL THEN
    RAISE EXCEPTION 'Only an active mentor can save a master meeting link';
  END IF;

  cleaned := NULLIF(btrim(COALESCE(p_meeting_url, '')), '');
  IF cleaned IS NOT NULL AND char_length(cleaned) > 2000 THEN
    RAISE EXCEPTION 'Meeting link must be 2000 characters or fewer';
  END IF;

  UPDATE public.mentors
  SET default_meeting_url = cleaned
  WHERE id = mentor
  RETURNING * INTO updated;

  IF cleaned IS NOT NULL THEN
    UPDATE public.mentor_meetings
    SET
      meeting_url = cleaned,
      google_calendar_sync_status = CASE
        WHEN google_calendar_event_id IS NULL
          AND google_calendar_sync_status = 'not_connected'
          THEN 'manual'
        ELSE google_calendar_sync_status
      END
    WHERE mentor_id = mentor
      AND status = 'scheduled'
      AND meeting_url IS NULL;
  END IF;

  RETURN updated;
END;
$$;

COMMENT ON FUNCTION public.set_mentor_default_meeting_url(text) IS
  'Saves the signed-in mentor''s reusable Meet URL and fills scheduled meetings that have no link yet.';

CREATE OR REPLACE FUNCTION public.create_mentor_meeting(
  p_student_id uuid,
  p_organization_id uuid,
  p_title text,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_timezone text DEFAULT 'Asia/Kolkata',
  p_description text DEFAULT NULL,
  p_meeting_url text DEFAULT NULL
)
RETURNS public.mentor_meetings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  mentor uuid;
  conflict public.mentor_meetings;
  created public.mentor_meetings;
  resolved_url text;
  sync_status text;
BEGIN
  mentor := public.require_mentor_meeting_write(p_student_id, p_organization_id);

  IF p_start_at IS NULL OR p_end_at IS NULL THEN
    RAISE EXCEPTION 'Meeting date and time are required';
  END IF;
  IF p_end_at <= p_start_at THEN
    RAISE EXCEPTION 'Meeting end time must be later than the start time';
  END IF;

  conflict := public.find_mentor_meeting_conflict(mentor, p_start_at, p_end_at, NULL);
  IF conflict.id IS NOT NULL THEN
    RAISE EXCEPTION 'Meeting overlaps another meeting: % (% to %)',
      conflict.title,
      conflict.start_at,
      conflict.end_at;
  END IF;

  resolved_url := NULLIF(btrim(COALESCE(p_meeting_url, '')), '');
  IF resolved_url IS NULL THEN
    SELECT default_meeting_url
    INTO resolved_url
    FROM public.mentors
    WHERE id = mentor;
  END IF;

  sync_status := CASE
    WHEN resolved_url IS NOT NULL THEN 'manual'
    ELSE 'not_connected'
  END;

  INSERT INTO public.mentor_meetings (
    mentor_id,
    student_id,
    organization_id,
    title,
    description,
    start_at,
    end_at,
    timezone,
    meeting_url,
    google_calendar_sync_status
  )
  VALUES (
    mentor,
    p_student_id,
    p_organization_id,
    COALESCE(NULLIF(btrim(COALESCE(p_title, '')), ''), '1:1 session'),
    p_description,
    p_start_at,
    p_end_at,
    COALESCE(NULLIF(btrim(COALESCE(p_timezone, '')), ''), 'Asia/Kolkata'),
    resolved_url,
    sync_status
  )
  RETURNING * INTO created;

  RETURN created;
END;
$$;

REVOKE ALL ON FUNCTION public.set_mentor_default_meeting_url(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_mentor_default_meeting_url(text) TO authenticated;
REVOKE ALL ON FUNCTION public.create_mentor_meeting(uuid, uuid, text, timestamptz, timestamptz, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_mentor_meeting(uuid, uuid, text, timestamptz, timestamptz, text, text, text) TO authenticated;
