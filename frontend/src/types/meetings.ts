export type MentorMeetingStatus = "scheduled" | "completed" | "cancelled"

export type MentorMeetingSyncStatus = "not_connected" | "pending" | "synced" | "failed" | "manual"

export const ALL_MEETING_ORGS = "all"
export const NO_MEETING_ORG = "none"

export type MentorMeeting = {
  id: string
  mentor_id: string
  student_id: string
  organization_id: string | null
  title: string
  description: string | null
  start_at: string
  end_at: string
  timezone: string
  status: MentorMeetingStatus
  meeting_url: string | null
  google_calendar_event_id: string | null
  google_calendar_sync_status: MentorMeetingSyncStatus
  cancelled_at: string | null
  cancelled_by: string | null
  completed_at: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export type MentorMeetingView = MentorMeeting & {
  studentName: string
  githubUsername: string
  organizationName: string
}

export type MentorMeetingEvent = {
  id: string
  meeting_id: string
  actor_id: string | null
  event_type: string
  previous_values: Record<string, unknown> | null
  new_values: Record<string, unknown> | null
  created_at: string
}

export type CalendarStudentOption = {
  studentId: string
  studentName: string
  githubUsername: string
  additional?: boolean
  organizationStudent?: boolean
  organizations: Array<{ organizationId: string; organizationName: string }>
}
