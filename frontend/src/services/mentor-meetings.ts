import { fetchAllRows, fetchAllRowsForIdChunks } from "@/lib/query"
import { requireSupabase } from "@/lib/supabase"
import { mentorStudentDisplayName } from "@/services/mentors"
import type {
  CalendarStudentOption,
  MentorMeeting,
  MentorMeetingEvent,
  MentorMeetingView,
} from "@/types/meetings"
import type { Student } from "@/types/database"

const MEETING_SELECT =
  "id, mentor_id, student_id, organization_id, title, description, start_at, end_at, timezone, status, meeting_url, google_calendar_event_id, google_calendar_sync_status, cancelled_at, cancelled_by, completed_at, created_by, created_at, updated_at"

type StudentNameRow = Pick<Student, "id" | "full_name" | "github_username" | "github_name">
type StudentOrganizationNameRow = { student_id: string; organization_name: string }

export function allOrgsMeetingOrganizationName(names: string[]): string {
  const unique = [...new Set(names.map((name) => name.trim()).filter(Boolean))].sort((left, right) =>
    left.localeCompare(right),
  )
  return unique.length > 0 ? unique.join(", ") : "All orgs"
}

async function attachMeetingDetails(meetings: MentorMeeting[], mentorId: string): Promise<MentorMeetingView[]> {
  if (meetings.length === 0) {
    return []
  }
  const client = requireSupabase()
  const studentIds = [...new Set(meetings.map((meeting) => meeting.student_id))]
  const organizationIds = [
    ...new Set(meetings.map((meeting) => meeting.organization_id).filter((id): id is string => Boolean(id))),
  ]
  const allOrgsStudentIds = [
    ...new Set(meetings.filter((meeting) => !meeting.organization_id).map((meeting) => meeting.student_id)),
  ]
  const [
    { data: students, error: studentError },
    { data: organizations, error: organizationError },
    membership,
    additionalRelationships,
  ] = await Promise.all([
    client.from("students").select("id, full_name, github_username, github_name").in("id", studentIds),
    organizationIds.length === 0
      ? Promise.resolve({ data: [], error: null })
      : client.from("gsoc_organizations").select("id, name").in("id", organizationIds),
    allOrgsStudentIds.length === 0
      ? Promise.resolve([] as StudentOrganizationNameRow[])
      : fetchAllRowsForIdChunks<StudentOrganizationNameRow>(allOrgsStudentIds, (chunk, from, to) =>
          client
            .from("mentor_organization_students")
            .select("student_id, organization_name")
            .eq("mentor_id", mentorId)
            .in("student_id", chunk)
            .order("organization_name")
            .range(from, to),
        ),
    allOrgsStudentIds.length === 0
      ? Promise.resolve([] as Array<{ student_id: string }>)
      : fetchAllRows<{ student_id: string }>((from, to) =>
          client
            .from("mentor_additional_students")
            .select("student_id")
            .eq("mentor_id", mentorId)
            .eq("is_active", true)
            .range(from, to),
        ),
  ])
  if (studentError) {
    throw new Error(studentError.message)
  }
  if (organizationError) {
    throw new Error(organizationError.message)
  }
  const studentsById = new Map((students as StudentNameRow[] | null)?.map((student) => [student.id, student]) ?? [])
  const organizationsById = new Map(
    ((organizations as Array<{ id: string; name: string }> | null) ?? []).map((organization) => [
      organization.id,
      organization.name,
    ]),
  )
  const studentOrganizationNames = new Map<string, string[]>()
  for (const row of membership) {
    const current = studentOrganizationNames.get(row.student_id) ?? []
    if (!current.includes(row.organization_name)) {
      current.push(row.organization_name)
    }
    studentOrganizationNames.set(row.student_id, current)
  }
  const additionalStudentIds = new Set(additionalRelationships.map((row) => row.student_id))

  return meetings.map((meeting) => {
    const student = studentsById.get(meeting.student_id)
    const organizationNames = studentOrganizationNames.get(meeting.student_id) ?? []
    return {
      ...meeting,
      studentName: student ? mentorStudentDisplayName(student) : "Student",
      githubUsername: student?.github_username ?? "",
      organizationName: meeting.organization_id
        ? (organizationsById.get(meeting.organization_id) ?? "Organization")
        : organizationNames.length > 0
          ? allOrgsMeetingOrganizationName(organizationNames)
          : additionalStudentIds.has(meeting.student_id)
            ? "Additional student"
            : "All orgs",
    }
  })
}

export async function listMentorMeetings(mentorId: string): Promise<MentorMeetingView[]> {
  const client = requireSupabase()
  const meetings = await fetchAllRows<MentorMeeting>((from, to) =>
    client
      .from("mentor_meetings")
      .select(MEETING_SELECT)
      .eq("mentor_id", mentorId)
      .order("start_at")
      .range(from, to),
  )
  return attachMeetingDetails(meetings, mentorId)
}

export async function listMentorStudentMeetings(
  mentorId: string,
  studentId: string,
): Promise<MentorMeeting[]> {
  const client = requireSupabase()
  return fetchAllRows<MentorMeeting>((from, to) =>
    client
      .from("mentor_meetings")
      .select(MEETING_SELECT)
      .eq("mentor_id", mentorId)
      .eq("student_id", studentId)
      .order("start_at", { ascending: false })
      .range(from, to),
  )
}

export async function listMeetingEvents(meetingId: string): Promise<MentorMeetingEvent[]> {
  const client = requireSupabase()
  return fetchAllRows<MentorMeetingEvent>((from, to) =>
    client
      .from("mentor_meeting_events")
      .select("id, meeting_id, actor_id, event_type, previous_values, new_values, created_at")
      .eq("meeting_id", meetingId)
      .order("created_at")
      .range(from, to),
  )
}

export async function createMentorMeeting(input: {
  studentId: string
  organizationId: string | null
  title: string
  description: string
  startAt: string
  endAt: string
  timezone: string
  meetingUrl: string
}): Promise<MentorMeeting> {
  const client = requireSupabase()
  const { data, error } = await client.rpc("create_mentor_meeting", {
    p_student_id: input.studentId,
    p_organization_id: input.organizationId,
    p_title: input.title,
    p_start_at: input.startAt,
    p_end_at: input.endAt,
    p_timezone: input.timezone,
    p_description: input.description || null,
    p_meeting_url: input.meetingUrl || null,
  })
  if (error) {
    throw new Error(error.message)
  }
  return data as MentorMeeting
}

export async function updateMentorMeeting(input: {
  meetingId: string
  title: string
  description: string
  startAt: string
  endAt: string
  timezone: string
  meetingUrl: string
}): Promise<MentorMeeting> {
  const client = requireSupabase()
  const { data, error } = await client.rpc("update_mentor_meeting", {
    p_meeting_id: input.meetingId,
    p_title: input.title,
    p_start_at: input.startAt,
    p_end_at: input.endAt,
    p_timezone: input.timezone,
    p_description: input.description || null,
    p_meeting_url: input.meetingUrl || null,
  })
  if (error) {
    throw new Error(error.message)
  }
  return data as MentorMeeting
}

export async function cancelMentorMeeting(meetingId: string): Promise<MentorMeeting> {
  const client = requireSupabase()
  const { data, error } = await client.rpc("cancel_mentor_meeting", { p_meeting_id: meetingId })
  if (error) {
    throw new Error(error.message)
  }
  return data as MentorMeeting
}

export async function completeMentorMeeting(meetingId: string): Promise<MentorMeeting> {
  const client = requireSupabase()
  const { data, error } = await client.rpc("complete_mentor_meeting", { p_meeting_id: meetingId })
  if (error) {
    throw new Error(error.message)
  }
  return data as MentorMeeting
}

export async function loadMentorDefaultMeetingUrl(mentorId: string): Promise<string | null> {
  const client = requireSupabase()
  const { data, error } = await client
    .from("mentors")
    .select("default_meeting_url")
    .eq("id", mentorId)
    .maybeSingle()
  if (error) {
    throw new Error(error.message)
  }
  const url = (data as { default_meeting_url?: string | null } | null)?.default_meeting_url
  return url?.trim() ? url.trim() : null
}

export async function setMentorDefaultMeetingUrl(meetingUrl: string): Promise<string | null> {
  const client = requireSupabase()
  const { data, error } = await client.rpc("set_mentor_default_meeting_url", {
    p_meeting_url: meetingUrl.trim() || null,
  })
  if (error) {
    throw new Error(error.message)
  }
  const url = (data as { default_meeting_url?: string | null } | null)?.default_meeting_url
  return url?.trim() ? url.trim() : null
}

export function calendarStudentsFromGroups(
  groups: Array<{
    organizationId: string
    organizationName: string
    students: Array<{ id: string; full_name: string | null; github_username: string; github_name: string | null }>
  }>,
): CalendarStudentOption[] {
  const students = new Map<string, CalendarStudentOption>()
  for (const group of groups) {
    for (const student of group.students) {
      const current = students.get(student.id)
      if (!current) {
        students.set(student.id, {
          studentId: student.id,
          studentName: mentorStudentDisplayName(student),
          githubUsername: student.github_username,
          organizationStudent: true,
          organizations: [{ organizationId: group.organizationId, organizationName: group.organizationName }],
        })
        continue
      }
      if (!current.organizations.some((organization) => organization.organizationId === group.organizationId)) {
        current.organizations.push({
          organizationId: group.organizationId,
          organizationName: group.organizationName,
        })
      }
    }
  }
  return [...students.values()].sort((left, right) => left.studentName.localeCompare(right.studentName))
}

export function mergeCalendarStudents(
  organizationStudents: CalendarStudentOption[],
  additionalStudents: CalendarStudentOption[],
): CalendarStudentOption[] {
  const students = new Map(organizationStudents.map((student) => [student.studentId, { ...student }]))
  for (const additional of additionalStudents) {
    const current = students.get(additional.studentId)
    if (!current) {
      students.set(additional.studentId, additional)
      continue
    }
    current.additional = true
    current.organizationStudent = true
  }
  return [...students.values()].sort((left, right) => left.studentName.localeCompare(right.studentName))
}

export function upcomingMeetings(meetings: MentorMeetingView[], now = new Date(), limit = 5): MentorMeetingView[] {
  return meetings
    .filter((meeting) => meeting.status === "scheduled" && Date.parse(meeting.end_at) > now.getTime())
    .sort((left, right) => Date.parse(left.start_at) - Date.parse(right.start_at))
    .slice(0, limit)
}
