import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { MentorCalendarPage } from "@/pages/MentorCalendarPage"
import {
  DEFAULT_MEETING_TIMEZONE,
  startOfWeekMonday,
  zonedDateTimeToUtc,
  zonedParts,
} from "@/lib/meeting-calendar"
import { loadGoogleCalendarStatus } from "@/services/mentor-google-calendar"
import { listMentorMeetings, loadMentorDefaultMeetingUrl } from "@/services/mentor-meetings"
import { loadMentorCalendarAdditionalStudents } from "@/services/mentor-additional-students"
import { loadMentorOrganizationDashboard } from "@/services/mentor-organization-workspace"
import type { AuthContextValue } from "@/types/auth"

const useAuthMock = vi.fn<() => AuthContextValue>()

vi.mock("@/hooks/auth-context", () => ({
  useAuth: () => useAuthMock(),
}))

vi.mock("@/services/mentor-organization-workspace", () => ({
  loadMentorOrganizationDashboard: vi.fn(),
}))

vi.mock("@/services/mentor-additional-students", () => ({
  loadMentorCalendarAdditionalStudents: vi.fn(),
}))

vi.mock("@/services/mentor-meetings", async () => {
  const actual = await vi.importActual<typeof import("@/services/mentor-meetings")>("@/services/mentor-meetings")
  return {
    ...actual,
    listMentorMeetings: vi.fn(),
    loadMentorDefaultMeetingUrl: vi.fn(),
    setMentorDefaultMeetingUrl: vi.fn(),
    createMentorMeeting: vi.fn(),
    updateMentorMeeting: vi.fn(),
    cancelMentorMeeting: vi.fn(),
    completeMentorMeeting: vi.fn(),
  }
})

vi.mock("@/services/mentor-google-calendar", () => ({
  loadGoogleCalendarStatus: vi.fn(),
  startGoogleCalendarConnect: vi.fn(),
  disconnectGoogleCalendar: vi.fn(),
  syncMeetingToGoogle: vi.fn(),
  cancelGoogleMeeting: vi.fn(),
}))

function mentorAuth(): AuthContextValue {
  return {
    status: "authenticated",
    session: null,
    user: null,
    role: "mentor",
    isAdmin: false,
    isMentor: true,
    mentor: {
      id: "mentor-1",
      user_id: "user-1",
      full_name: "Priya Shah",
      github_username: "priyashah",
      email: "priya@example.com",
      is_active: true,
    },
    error: null,
    signIn: vi.fn(),
    signOut: vi.fn(),
  }
}

describe("MentorCalendarPage", () => {
  beforeEach(() => {
    useAuthMock.mockReturnValue(mentorAuth())
    vi.mocked(loadGoogleCalendarStatus).mockResolvedValue({
      configured: false,
      connected: false,
      googleEmail: null,
    })
    vi.mocked(loadMentorDefaultMeetingUrl).mockResolvedValue(null)
    vi.mocked(loadMentorCalendarAdditionalStudents).mockResolvedValue([])
    vi.mocked(loadMentorOrganizationDashboard).mockResolvedValue({
      students: [],
      assignedStudentCount: 1,
      assignedOrganizationCount: 1,
      mergedPullRequestCount: 0,
      organizationGroups: [
        {
          organizationId: "org-1",
          organizationName: "FOSSASIA",
          students: [
            {
              id: "student-1",
              full_name: "Ada Lovelace",
              github_username: "adalovelace",
              github_name: null,
              profile_url: "https://github.com/adalovelace",
              avatar_url: null,
              is_active: true,
              cohort_id: "cohort-1",
              openPullRequests: 1,
              reviewedPullRequests: 0,
              mergedPullRequests: 0,
              lastActivityAt: null,
            },
          ],
        },
      ],
      openPullRequestCount: 1,
      organizationCount: 1,
      recentlyUpdatedStudents: [],
      reviewSummary: {
        openPullRequests: 1,
        reviewedPullRequests: 0,
        pendingPullRequests: 1,
        completionPercent: 0,
      },
      pendingReviews: [],
      recentlyUpdatedRecords: [],
      approachingGoals: [],
      overdueGoals: [],
      studentsNeedingCheckIn: [],
    })
    const weekStart = startOfWeekMonday(zonedParts(new Date(), DEFAULT_MEETING_TIMEZONE).isoDate)
    vi.mocked(listMentorMeetings).mockResolvedValue([
      {
        id: "meeting-1",
        mentor_id: "mentor-1",
        student_id: "student-1",
        organization_id: "org-1",
        title: "1:1 session with Ada Lovelace",
        description: null,
        start_at: zonedDateTimeToUtc(weekStart, "10:00", DEFAULT_MEETING_TIMEZONE).toISOString(),
        end_at: zonedDateTimeToUtc(weekStart, "10:30", DEFAULT_MEETING_TIMEZONE).toISOString(),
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
        studentName: "Ada Lovelace",
        githubUsername: "adalovelace",
        organizationName: "FOSSASIA",
      },
    ])
  })

  it("shows the weekly calendar and default meeting title", async () => {
    render(
      <MemoryRouter>
        <MentorCalendarPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText("Calendar")).toBeInTheDocument()
    expect(screen.getByText("Previous week")).toBeInTheDocument()
    expect(screen.getByText("Today")).toBeInTheDocument()
    expect(screen.getByText("Next week")).toBeInTheDocument()
    expect(screen.getByText("Mon")).toBeInTheDocument()
    expect(screen.getByText("Sun")).toBeInTheDocument()
    expect(screen.getAllByText("12:00").length).toBeGreaterThan(0)
    expect(screen.getByText("00:00")).toBeInTheDocument()
    expect(screen.getByText("11:00")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Show full day" })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: /10:00 1:1 session with Ada Lovelace/ })).toBeInTheDocument()
    expect(screen.queryByText("Google Calendar is not configured.")).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Create master link" })).toBeInTheDocument()
    expect(screen.getByTestId("calendar-sidebar")).toContainElement(
      screen.getByRole("button", { name: "Schedule meeting" }),
    )
    expect(screen.getByTestId("calendar-sidebar")).toContainElement(
      screen.getByRole("button", { name: "Create master link" }),
    )
    expect(screen.getByTestId("calendar-sidebar")).toContainElement(
      screen.getByRole("button", { name: "Previous week" }),
    )

    await userEvent.click(screen.getByRole("button", { name: "Schedule meeting" }))
    expect(screen.getByDisplayValue("1:1 session with Ada Lovelace")).toBeInTheDocument()
    expect(screen.getByRole("option", { name: "FOSSASIA" })).toBeInTheDocument()
    expect(screen.getByRole("option", { name: "All orgs" })).toBeInTheDocument()
    expect(screen.getByText("Start time (24 hours format)")).toBeInTheDocument()
    expect(screen.getByLabelText("Start time hour")).toHaveDisplayValue("10")
    expect(screen.getByLabelText("Start time minute")).toHaveDisplayValue("00")
    expect(screen.getByLabelText("Agenda")).toHaveDisplayValue(
      "general meetup to review open source activity.",
    )
    expect(screen.queryByText("AM")).not.toBeInTheDocument()
    expect(screen.queryByText("PM")).not.toBeInTheDocument()
  })

  it("opens a meeting card with the student, time, and organization", async () => {
    render(
      <MemoryRouter>
        <MentorCalendarPage />
      </MemoryRouter>,
    )

    await userEvent.click(await screen.findByRole("button", { name: /1:1 session with Ada Lovelace/ }))
    expect(screen.getByRole("heading", { name: "1:1 session with Ada Lovelace" })).toBeInTheDocument()
    expect(screen.getByText("Ada Lovelace · @adalovelace")).toBeInTheDocument()
    expect(screen.getByText("Time:")).toBeInTheDocument()
    expect(screen.getByText("10:00 – 10:30")).toBeInTheDocument()
    expect(screen.getByText("Organization:")).toBeInTheDocument()
    expect(screen.getByText("FOSSASIA")).toBeInTheDocument()
    expect(screen.getByText("Agenda")).toBeInTheDocument()
    expect(screen.getByText("No agenda")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Open student" })).toHaveAttribute(
      "href",
      "/mentor/organizations/org-1/students/student-1",
    )
    expect(screen.queryByText("Created:")).not.toBeInTheDocument()
    expect(screen.queryByText("Last updated:")).not.toBeInTheDocument()
  })

  it("lists every student organization name on an All orgs meeting card", async () => {
    vi.mocked(loadMentorOrganizationDashboard).mockResolvedValue({
      students: [],
      assignedStudentCount: 1,
      assignedOrganizationCount: 2,
      mergedPullRequestCount: 0,
      organizationGroups: [
        {
          organizationId: "org-1",
          organizationName: "FOSSASIA",
          students: [
            {
              id: "student-1",
              full_name: "Ada Lovelace",
              github_username: "adalovelace",
              github_name: null,
              profile_url: "https://github.com/adalovelace",
              avatar_url: null,
              is_active: true,
              cohort_id: "cohort-1",
              openPullRequests: 1,
              reviewedPullRequests: 0,
              mergedPullRequests: 0,
              lastActivityAt: null,
            },
          ],
        },
        {
          organizationId: "org-2",
          organizationName: "NumFOCUS",
          students: [
            {
              id: "student-1",
              full_name: "Ada Lovelace",
              github_username: "adalovelace",
              github_name: null,
              profile_url: "https://github.com/adalovelace",
              avatar_url: null,
              is_active: true,
              cohort_id: "cohort-1",
              openPullRequests: 1,
              reviewedPullRequests: 0,
              mergedPullRequests: 0,
              lastActivityAt: null,
            },
          ],
        },
      ],
      openPullRequestCount: 1,
      organizationCount: 2,
      recentlyUpdatedStudents: [],
      reviewSummary: {
        openPullRequests: 1,
        reviewedPullRequests: 0,
        pendingPullRequests: 1,
        completionPercent: 0,
      },
      pendingReviews: [],
      recentlyUpdatedRecords: [],
      approachingGoals: [],
      overdueGoals: [],
      studentsNeedingCheckIn: [],
    })
    const weekStart = startOfWeekMonday(zonedParts(new Date(), DEFAULT_MEETING_TIMEZONE).isoDate)
    vi.mocked(listMentorMeetings).mockResolvedValue([
      {
        id: "meeting-all",
        mentor_id: "mentor-1",
        student_id: "student-1",
        organization_id: null,
        title: "1:1 session with Ada Lovelace",
        description: null,
        start_at: zonedDateTimeToUtc(weekStart, "10:00", DEFAULT_MEETING_TIMEZONE).toISOString(),
        end_at: zonedDateTimeToUtc(weekStart, "10:30", DEFAULT_MEETING_TIMEZONE).toISOString(),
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
        studentName: "Ada Lovelace",
        githubUsername: "adalovelace",
        organizationName: "FOSSASIA, NumFOCUS",
      },
    ])

    render(
      <MemoryRouter>
        <MentorCalendarPage />
      </MemoryRouter>,
    )

    await userEvent.click(await screen.findByRole("button", { name: /1:1 session with Ada Lovelace/ }))
    expect(screen.getByText("Organization:")).toBeInTheDocument()
    expect(screen.getByText("FOSSASIA, NumFOCUS")).toBeInTheDocument()
    expect(screen.queryByText("All orgs")).not.toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Open student" })).toHaveAttribute(
      "href",
      "/mentor/students/student-1",
    )
  })

  it("opens the master link dialog and prefills new meetings with the saved link", async () => {
    vi.mocked(loadMentorDefaultMeetingUrl).mockResolvedValue("https://meet.google.com/master-link")
    render(
      <MemoryRouter>
        <MentorCalendarPage />
      </MemoryRouter>,
    )

    expect(await screen.findByRole("button", { name: "Master link" })).toBeInTheDocument()
    await userEvent.click(screen.getByRole("button", { name: "Master link" }))
    expect(screen.getByDisplayValue("https://meet.google.com/master-link")).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Cancel" }))
    await userEvent.click(screen.getByRole("button", { name: "Schedule meeting" }))
    expect(screen.getByDisplayValue("https://meet.google.com/master-link")).toBeInTheDocument()
  })
})
