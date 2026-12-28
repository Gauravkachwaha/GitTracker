-- Phase 9: organization-aware mentoring calendar.
-- Meetings belong to a mentor, student, and organization. Writes go through
-- SECURITY DEFINER RPCs. Cancelled meetings stay in history. Google OAuth
-- tokens are stored in a table with no authenticated grants.

CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE public.mentor_meetings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mentor_id uuid NOT NULL REFERENCES public.mentors (id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.students (id) ON DELETE RESTRICT,
  organization_id uuid NOT NULL REFERENCES public.gsoc_organizations (id) ON DELETE RESTRICT,
  title text NOT NULL,
  description text,
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  status text NOT NULL DEFAULT 'scheduled',
  meeting_url text,
  google_calendar_event_id text,
  google_calendar_sync_status text NOT NULL DEFAULT 'not_connected',
  cancelled_at timestamptz,
  cancelled_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  completed_at timestamptz,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mentor_meetings_title_length CHECK (
    char_length(btrim(title)) BETWEEN 1 AND 200
  ),
  CONSTRAINT mentor_meetings_description_length CHECK (
    description IS NULL OR char_length(btrim(description)) BETWEEN 1 AND 4000
  ),
  CONSTRAINT mentor_meetings_end_after_start CHECK (end_at > start_at),
  CONSTRAINT mentor_meetings_status_valid CHECK (
    status IN ('scheduled', 'completed', 'cancelled')
  ),
  CONSTRAINT mentor_meetings_sync_status_valid CHECK (
    google_calendar_sync_status IN ('not_connected', 'pending', 'synced', 'failed', 'manual')
  ),
  CONSTRAINT mentor_meetings_cancelled_matches_status CHECK (
    (status = 'cancelled' AND cancelled_at IS NOT NULL)
    OR (status <> 'cancelled' AND cancelled_at IS NULL AND cancelled_by IS NULL)
  ),
  CONSTRAINT mentor_meetings_completed_matches_status CHECK (
    (status = 'completed' AND completed_at IS NOT NULL)
    OR (status <> 'completed' AND completed_at IS NULL)
  ),
  CONSTRAINT mentor_meetings_url_length CHECK (
    meeting_url IS NULL OR char_length(btrim(meeting_url)) BETWEEN 1 AND 2000
  )
);

COMMENT ON TABLE public.mentor_meetings IS
  'Mentor meetings with an assigned student in one organization. Cancelled rows remain for history.';

CREATE INDEX mentor_meetings_mentor_start_idx
  ON public.mentor_meetings (mentor_id, start_at);

CREATE INDEX mentor_meetings_student_id_idx
  ON public.mentor_meetings (student_id, start_at DESC);

CREATE INDEX mentor_meetings_organization_id_idx
  ON public.mentor_meetings (organization_id, start_at DESC);

CREATE INDEX mentor_meetings_status_idx
  ON public.mentor_meetings (mentor_id, status, start_at);

ALTER TABLE public.mentor_meetings
  ADD CONSTRAINT mentor_meetings_no_overlap
  EXCLUDE USING gist (
    mentor_id WITH =,
    tstzrange(start_at, end_at, '[)') WITH &&
  )
  WHERE (status <> 'cancelled');

CREATE TRIGGER mentor_meetings_set_updated_at
BEFORE UPDATE ON public.mentor_meetings
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.mentor_meeting_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id uuid NOT NULL REFERENCES public.mentor_meetings (id) ON DELETE CASCADE,
  actor_id uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  event_type text NOT NULL,
  previous_values jsonb,
  new_values jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mentor_meeting_events_type_valid CHECK (
    event_type IN ('created', 'updated', 'rescheduled', 'cancelled', 'completed', 'google_sync')
  )
);

COMMENT ON TABLE public.mentor_meeting_events IS
  'Append-only history of meeting creation, edits, reschedules, cancellations, completion, and Google sync.';

CREATE INDEX mentor_meeting_events_meeting_id_idx
  ON public.mentor_meeting_events (meeting_id, created_at);

CREATE TABLE public.mentor_google_calendar_tokens (
  mentor_id uuid PRIMARY KEY REFERENCES public.mentors (id) ON DELETE CASCADE,
  google_email text,
  refresh_token text NOT NULL,
  access_token text,
  token_expires_at timestamptz,
  scopes text,
  connected_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.mentor_google_calendar_tokens IS
  'Server-only Google Calendar OAuth tokens. Authenticated clients have no grants.';

CREATE TRIGGER mentor_google_calendar_tokens_set_updated_at
BEFORE UPDATE ON public.mentor_google_calendar_tokens
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.mentor_google_oauth_states (
  state text PRIMARY KEY,
  mentor_id uuid NOT NULL REFERENCES public.mentors (id) ON DELETE CASCADE,
  redirect_to text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.mentor_google_oauth_states IS
  'Short-lived Google OAuth state values. Authenticated clients have no grants.';

CREATE OR REPLACE FUNCTION public.prevent_mentor_meeting_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'Meeting history cannot be changed';
END;
$$;

CREATE TRIGGER mentor_meeting_events_immutable
BEFORE UPDATE OR DELETE ON public.mentor_meeting_events
FOR EACH ROW
EXECUTE FUNCTION public.prevent_mentor_meeting_event_mutation();

CREATE OR REPLACE FUNCTION public.mentor_meeting_snapshot(p_meeting public.mentor_meetings)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'title', p_meeting.title,
    'description', p_meeting.description,
    'start_at', p_meeting.start_at,
    'end_at', p_meeting.end_at,
    'timezone', p_meeting.timezone,
    'status', p_meeting.status,
    'meeting_url', p_meeting.meeting_url,
    'google_calendar_event_id', p_meeting.google_calendar_event_id,
    'google_calendar_sync_status', p_meeting.google_calendar_sync_status,
    'student_id', p_meeting.student_id,
    'organization_id', p_meeting.organization_id
  );
$$;

CREATE OR REPLACE FUNCTION public.enforce_mentor_meeting_identity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_by = COALESCE(NEW.created_by, (SELECT auth.uid()));
    NEW.title = btrim(NEW.title);
    NEW.description = NULLIF(btrim(COALESCE(NEW.description, '')), '');
    NEW.meeting_url = NULLIF(btrim(COALESCE(NEW.meeting_url, '')), '');
    NEW.timezone = COALESCE(NULLIF(btrim(NEW.timezone), ''), 'Asia/Kolkata');
    NEW.status = COALESCE(NEW.status, 'scheduled');
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.mentor_id IS DISTINCT FROM OLD.mentor_id
      OR NEW.student_id IS DISTINCT FROM OLD.student_id
      OR NEW.organization_id IS DISTINCT FROM OLD.organization_id
      OR NEW.created_by IS DISTINCT FROM OLD.created_by
      OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Meeting identity cannot be changed';
    END IF;
    NEW.title = btrim(NEW.title);
    NEW.description = NULLIF(btrim(COALESCE(NEW.description, '')), '');
    NEW.meeting_url = NULLIF(btrim(COALESCE(NEW.meeting_url, '')), '');
    NEW.timezone = COALESCE(NULLIF(btrim(NEW.timezone), ''), OLD.timezone);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = NEW.timezone) THEN
    RAISE EXCEPTION 'Meeting timezone is not valid';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER mentor_meetings_enforce_identity
BEFORE INSERT OR UPDATE ON public.mentor_meetings
FOR EACH ROW
EXECUTE FUNCTION public.enforce_mentor_meeting_identity();

CREATE OR REPLACE FUNCTION public.record_mentor_meeting_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  event_name text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.mentor_meeting_events (meeting_id, actor_id, event_type, new_values)
    VALUES (NEW.id, (SELECT auth.uid()), 'created', public.mentor_meeting_snapshot(NEW));
    RETURN NEW;
  END IF;

  IF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
    event_name := 'cancelled';
  ELSIF NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed' THEN
    event_name := 'completed';
  ELSIF NEW.start_at IS DISTINCT FROM OLD.start_at OR NEW.end_at IS DISTINCT FROM OLD.end_at THEN
    event_name := 'rescheduled';
  ELSIF NEW.google_calendar_event_id IS DISTINCT FROM OLD.google_calendar_event_id
    OR NEW.google_calendar_sync_status IS DISTINCT FROM OLD.google_calendar_sync_status
    OR NEW.meeting_url IS DISTINCT FROM OLD.meeting_url THEN
    event_name := 'google_sync';
  ELSE
    event_name := 'updated';
  END IF;

  INSERT INTO public.mentor_meeting_events (
    meeting_id,
    actor_id,
    event_type,
    previous_values,
    new_values
  )
  VALUES (
    NEW.id,
    (SELECT auth.uid()),
    event_name,
    public.mentor_meeting_snapshot(OLD),
    public.mentor_meeting_snapshot(NEW)
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER mentor_meetings_record_event
AFTER INSERT OR UPDATE ON public.mentor_meetings
FOR EACH ROW
EXECUTE FUNCTION public.record_mentor_meeting_event();

CREATE OR REPLACE FUNCTION public.find_mentor_meeting_conflict(
  p_mentor_id uuid,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_exclude_meeting_id uuid DEFAULT NULL
)
RETURNS public.mentor_meetings
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT meetings.*
  FROM public.mentor_meetings AS meetings
  WHERE meetings.mentor_id = p_mentor_id
    AND meetings.status <> 'cancelled'
    AND (p_exclude_meeting_id IS NULL OR meetings.id <> p_exclude_meeting_id)
    AND tstzrange(meetings.start_at, meetings.end_at, '[)') && tstzrange(p_start_at, p_end_at, '[)')
  ORDER BY meetings.start_at
  LIMIT 1;
$$;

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
  IF p_organization_id IS NULL OR NOT (SELECT public.mentor_has_organization(p_organization_id)) THEN
    RAISE EXCEPTION 'Meeting organization is not assigned to this mentor';
  END IF;
  IF p_student_id IS NULL
    OR NOT (SELECT public.is_mentor_organization_student(p_student_id, p_organization_id)) THEN
    RAISE EXCEPTION 'Student is outside this mentor organization scope';
  END IF;
  RETURN mentor;
END;
$$;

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

  sync_status := CASE
    WHEN NULLIF(btrim(COALESCE(p_meeting_url, '')), '') IS NOT NULL THEN 'manual'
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
    p_meeting_url,
    sync_status
  )
  RETURNING * INTO created;

  RETURN created;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_mentor_meeting(
  p_meeting_id uuid,
  p_title text,
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_timezone text,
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
  existing public.mentor_meetings;
  conflict public.mentor_meetings;
  updated public.mentor_meetings;
BEGIN
  mentor := (SELECT public.current_mentor_id());
  IF mentor IS NULL THEN
    RAISE EXCEPTION 'Only an active mentor can manage meetings';
  END IF;

  SELECT * INTO existing
  FROM public.mentor_meetings
  WHERE id = p_meeting_id
    AND mentor_id = mentor;

  IF existing.id IS NULL THEN
    RAISE EXCEPTION 'Meeting not found';
  END IF;
  IF existing.status = 'cancelled' THEN
    RAISE EXCEPTION 'Cancelled meetings cannot be edited';
  END IF;

  mentor := public.require_mentor_meeting_write(existing.student_id, existing.organization_id);

  IF p_start_at IS NULL OR p_end_at IS NULL THEN
    RAISE EXCEPTION 'Meeting date and time are required';
  END IF;
  IF p_end_at <= p_start_at THEN
    RAISE EXCEPTION 'Meeting end time must be later than the start time';
  END IF;

  conflict := public.find_mentor_meeting_conflict(mentor, p_start_at, p_end_at, existing.id);
  IF conflict.id IS NOT NULL THEN
    RAISE EXCEPTION 'Meeting overlaps another meeting: % (% to %)',
      conflict.title,
      conflict.start_at,
      conflict.end_at;
  END IF;

  UPDATE public.mentor_meetings
  SET
    title = COALESCE(NULLIF(btrim(COALESCE(p_title, '')), ''), existing.title),
    description = p_description,
    start_at = p_start_at,
    end_at = p_end_at,
    timezone = COALESCE(NULLIF(btrim(COALESCE(p_timezone, '')), ''), existing.timezone),
    meeting_url = COALESCE(p_meeting_url, existing.meeting_url),
    google_calendar_sync_status = CASE
      WHEN p_meeting_url IS NOT NULL
        AND NULLIF(btrim(p_meeting_url), '') IS NOT NULL
        AND existing.google_calendar_event_id IS NULL
        THEN 'manual'
      ELSE existing.google_calendar_sync_status
    END
  WHERE id = existing.id
  RETURNING * INTO updated;

  RETURN updated;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_mentor_meeting(p_meeting_id uuid)
RETURNS public.mentor_meetings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  mentor uuid;
  existing public.mentor_meetings;
  cancelled public.mentor_meetings;
BEGIN
  mentor := (SELECT public.current_mentor_id());
  IF mentor IS NULL THEN
    RAISE EXCEPTION 'Only an active mentor can manage meetings';
  END IF;

  SELECT * INTO existing
  FROM public.mentor_meetings
  WHERE id = p_meeting_id
    AND mentor_id = mentor;

  IF existing.id IS NULL THEN
    RAISE EXCEPTION 'Meeting not found';
  END IF;
  IF existing.status = 'cancelled' THEN
    RETURN existing;
  END IF;

  mentor := public.require_mentor_meeting_write(existing.student_id, existing.organization_id);

  UPDATE public.mentor_meetings
  SET
    status = 'cancelled',
    cancelled_at = now(),
    cancelled_by = (SELECT auth.uid()),
    completed_at = NULL
  WHERE id = existing.id
  RETURNING * INTO cancelled;

  RETURN cancelled;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_mentor_meeting(p_meeting_id uuid)
RETURNS public.mentor_meetings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  mentor uuid;
  existing public.mentor_meetings;
  completed public.mentor_meetings;
BEGIN
  mentor := (SELECT public.current_mentor_id());
  IF mentor IS NULL THEN
    RAISE EXCEPTION 'Only an active mentor can manage meetings';
  END IF;

  SELECT * INTO existing
  FROM public.mentor_meetings
  WHERE id = p_meeting_id
    AND mentor_id = mentor;

  IF existing.id IS NULL THEN
    RAISE EXCEPTION 'Meeting not found';
  END IF;
  IF existing.status = 'cancelled' THEN
    RAISE EXCEPTION 'Cancelled meetings cannot be marked completed';
  END IF;
  IF existing.status = 'completed' THEN
    RETURN existing;
  END IF;
  IF existing.end_at > now() THEN
    RAISE EXCEPTION 'Only a past meeting can be marked completed';
  END IF;

  mentor := public.require_mentor_meeting_write(existing.student_id, existing.organization_id);

  UPDATE public.mentor_meetings
  SET
    status = 'completed',
    completed_at = now()
  WHERE id = existing.id
  RETURNING * INTO completed;

  RETURN completed;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_mentor_meeting_google_sync(
  p_meeting_id uuid,
  p_event_id text,
  p_meeting_url text,
  p_sync_status text
)
RETURNS public.mentor_meetings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  mentor uuid;
  existing public.mentor_meetings;
  updated public.mentor_meetings;
BEGIN
  mentor := (SELECT public.current_mentor_id());
  IF mentor IS NULL THEN
    RAISE EXCEPTION 'Only an active mentor can manage meetings';
  END IF;

  SELECT * INTO existing
  FROM public.mentor_meetings
  WHERE id = p_meeting_id
    AND mentor_id = mentor;

  IF existing.id IS NULL THEN
    RAISE EXCEPTION 'Meeting not found';
  END IF;

  IF p_sync_status NOT IN ('not_connected', 'pending', 'synced', 'failed', 'manual') THEN
    RAISE EXCEPTION 'Google Calendar sync status is not valid';
  END IF;

  UPDATE public.mentor_meetings
  SET
    google_calendar_event_id = NULLIF(btrim(COALESCE(p_event_id, '')), ''),
    meeting_url = COALESCE(NULLIF(btrim(COALESCE(p_meeting_url, '')), ''), existing.meeting_url),
    google_calendar_sync_status = p_sync_status
  WHERE id = existing.id
  RETURNING * INTO updated;

  RETURN updated;
END;
$$;

CREATE OR REPLACE FUNCTION public.mentor_google_calendar_status()
RETURNS TABLE (connected boolean, google_email text)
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
    connected := false;
    google_email := NULL;
    RETURN NEXT;
    RETURN;
  END IF;

  RETURN QUERY
  SELECT true, tokens.google_email
  FROM public.mentor_google_calendar_tokens AS tokens
  WHERE tokens.mentor_id = mentor;

  IF NOT FOUND THEN
    connected := false;
    google_email := NULL;
    RETURN NEXT;
  END IF;
END;
$$;

ALTER TABLE public.mentor_meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mentor_meetings FORCE ROW LEVEL SECURITY;
ALTER TABLE public.mentor_meeting_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mentor_meeting_events FORCE ROW LEVEL SECURITY;
ALTER TABLE public.mentor_google_calendar_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mentor_google_calendar_tokens FORCE ROW LEVEL SECURITY;
ALTER TABLE public.mentor_google_oauth_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mentor_google_oauth_states FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.mentor_meetings FROM anon, authenticated, PUBLIC;
REVOKE ALL ON TABLE public.mentor_meeting_events FROM anon, authenticated, PUBLIC;
REVOKE ALL ON TABLE public.mentor_google_calendar_tokens FROM anon, authenticated, PUBLIC;
REVOKE ALL ON TABLE public.mentor_google_oauth_states FROM anon, authenticated, PUBLIC;

GRANT SELECT ON TABLE public.mentor_meetings TO authenticated;
GRANT SELECT ON TABLE public.mentor_meeting_events TO authenticated;
GRANT ALL ON TABLE public.mentor_google_calendar_tokens TO service_role;
GRANT ALL ON TABLE public.mentor_google_oauth_states TO service_role;

CREATE POLICY mentor_meetings_admin_select
ON public.mentor_meetings FOR SELECT TO authenticated
USING ((SELECT public.is_admin()));

CREATE POLICY mentor_meetings_mentor_select
ON public.mentor_meetings FOR SELECT TO authenticated
USING (mentor_id = (SELECT public.current_mentor_id()));

CREATE POLICY mentor_meeting_events_admin_select
ON public.mentor_meeting_events FOR SELECT TO authenticated
USING ((SELECT public.is_admin()));

CREATE POLICY mentor_meeting_events_mentor_select
ON public.mentor_meeting_events FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.mentor_meetings
    WHERE mentor_meetings.id = mentor_meeting_events.meeting_id
      AND mentor_meetings.mentor_id = (SELECT public.current_mentor_id())
  )
);

REVOKE ALL ON FUNCTION public.prevent_mentor_meeting_event_mutation() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mentor_meeting_snapshot(public.mentor_meetings) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.enforce_mentor_meeting_identity() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_mentor_meeting_event() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.find_mentor_meeting_conflict(uuid, timestamptz, timestamptz, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.require_mentor_meeting_write(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_mentor_meeting(uuid, uuid, text, timestamptz, timestamptz, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.update_mentor_meeting(uuid, text, timestamptz, timestamptz, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cancel_mentor_meeting(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.complete_mentor_meeting(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_mentor_meeting_google_sync(uuid, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mentor_google_calendar_status() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.create_mentor_meeting(uuid, uuid, text, timestamptz, timestamptz, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_mentor_meeting(uuid, text, timestamptz, timestamptz, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_mentor_meeting(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_mentor_meeting(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_mentor_meeting_google_sync(uuid, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mentor_google_calendar_status() TO authenticated;
