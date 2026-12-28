import { beforeEach, describe, expect, it, vi } from "vitest"

const from = vi.fn()

vi.mock("@/lib/supabase", () => ({
  requireSupabase: () => ({ from }),
}))

import {
  allOrgsMeetingOrganizationName,
  listMentorMeetings,
  mergeCalendarStudents,
} from "@/services/mentor-meetings"

function queryResult(data: unknown) {
  const result = Promise.resolve({ data, error: null })
  const builder: {
    select: () => typeof builder
    eq: () => typeof builder
    in: () => typeof builder
    order: () => typeof builder
    range: () => Promise<{ data: unknown; error: null }>
    then: Promise<{ data: unknown; error: null }>["then"]
  } = {
    select: () => builder,
    eq: () => builder,
    in: () => builder,
    order: () => builder,
    range: () => result,
    then: result.then.bind(result),
  }
  return builder
}

describe("allOrgsMeetingOrganizationName", () => {
  it("joins unique student organization names in alphabetical order", () => {
    expect(allOrgsMeetingOrganizationName(["NumFOCUS", "FOSSASIA", "NumFOCUS", " "])).toBe(
      "FOSSASIA, NumFOCUS",
    )
  })

  it("falls back to All orgs when no student organization names are available", () => {
    expect(allOrgsMeetingOrganizationName([])).toBe("All orgs")
  })
})

describe("listMentorMeetings", () => {
  beforeEach(() => {
    from.mockReset()
  })

  it("lists the student's organization names on All orgs meetings", async () => {
    from.mockImplementation((table: string) => {
      if (table === "mentor_meetings") {
        return queryResult([
          {
            id: "meeting-1",
            mentor_id: "mentor-1",
            student_id: "student-1",
            organization_id: null,
            title: "1:1 session with Ada Lovelace",
            description: null,
            start_at: "2026-12-28T04:30:00.000Z",
            end_at: "2026-12-28T05:00:00.000Z",
            timezone: "Asia/Kolkata",
            status: "scheduled",
            meeting_url: null,
            google_calendar_event_id: null,
            google_calendar_sync_status: "not_connected",
            cancelled_at: null,
            cancelled_by: null,
            completed_at: null,
            created_by: "user-1",
            created_at: "2026-12-26T00:00:00.000Z",
            updated_at: "2026-12-26T00:00:00.000Z",
          },
        ])
      }
      if (table === "students") {
        return queryResult([
          {
            id: "student-1",
            full_name: "Ada Lovelace",
            github_username: "adalovelace",
            github_name: null,
          },
        ])
      }
      if (table === "mentor_organization_students") {
        return queryResult([
          { student_id: "student-1", organization_name: "NumFOCUS" },
          { student_id: "student-1", organization_name: "FOSSASIA" },
        ])
      }
      return queryResult([])
    })

    const meetings = await listMentorMeetings("mentor-1")
    expect(meetings).toHaveLength(1)
    expect(meetings[0]?.organization_id).toBeNull()
    expect(meetings[0]?.organizationName).toBe("FOSSASIA, NumFOCUS")
  })

  it("labels additional student meetings that have no organization context", async () => {
    from.mockImplementation((table: string) => {
      if (table === "mentor_meetings") {
        return queryResult([
          {
            id: "meeting-2",
            mentor_id: "mentor-1",
            student_id: "student-2",
            organization_id: null,
            title: "1:1 session with Grace Hopper",
            description: null,
            start_at: "2026-12-28T04:30:00.000Z",
            end_at: "2026-12-28T05:00:00.000Z",
            timezone: "Asia/Kolkata",
            status: "scheduled",
            meeting_url: null,
            google_calendar_event_id: null,
            google_calendar_sync_status: "not_connected",
            cancelled_at: null,
            cancelled_by: null,
            completed_at: null,
            created_by: "user-1",
            created_at: "2026-12-26T00:00:00.000Z",
            updated_at: "2026-12-26T00:00:00.000Z",
          },
        ])
      }
      if (table === "students") {
        return queryResult([
          {
            id: "student-2",
            full_name: "Grace Hopper",
            github_username: "ghopper",
            github_name: null,
          },
        ])
      }
      if (table === "mentor_additional_students") {
        return queryResult([{ student_id: "student-2" }])
      }
      return queryResult([])
    })

    const meetings = await listMentorMeetings("mentor-1")
    expect(meetings[0]?.organizationName).toBe("Additional student")
  })
})

describe("mergeCalendarStudents", () => {
  it("keeps organization students and adds additional students once", () => {
    expect(
      mergeCalendarStudents(
        [
          {
            studentId: "student-1",
            studentName: "Ada Lovelace",
            githubUsername: "adalovelace",
            organizationStudent: true,
            organizations: [{ organizationId: "org-1", organizationName: "FOSSASIA" }],
          },
        ],
        [
          {
            studentId: "student-1",
            studentName: "Ada Lovelace",
            githubUsername: "adalovelace",
            additional: true,
            organizationStudent: true,
            organizations: [{ organizationId: "org-1", organizationName: "FOSSASIA" }],
          },
          {
            studentId: "student-2",
            studentName: "Grace Hopper",
            githubUsername: "ghopper",
            additional: true,
            organizationStudent: false,
            organizations: [],
          },
        ],
      ).map((student) => student.studentId),
    ).toEqual(["student-1", "student-2"])
  })
})
