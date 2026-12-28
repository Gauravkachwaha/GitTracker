import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import { describe, expect, it, vi } from "vitest"

import { MeetingDetailDialog } from "@/components/calendar/MeetingDetailDialog"
import { DEFAULT_MEETING_TIMEZONE, zonedDateTimeToUtc } from "@/lib/meeting-calendar"
import type { MentorMeetingView } from "@/types/meetings"

function meeting(overrides: Partial<MentorMeetingView> = {}): MentorMeetingView {
  return {
    id: "meeting-1",
    mentor_id: "mentor-1",
    student_id: "student-1",
    organization_id: "org-1",
    title: "1:1 session with Ada Lovelace",
    description: "Review the first pull request.",
    start_at: zonedDateTimeToUtc("2027-12-28", "10:00", DEFAULT_MEETING_TIMEZONE).toISOString(),
    end_at: zonedDateTimeToUtc("2027-12-28", "10:30", DEFAULT_MEETING_TIMEZONE).toISOString(),
    timezone: DEFAULT_MEETING_TIMEZONE,
    status: "scheduled",
    meeting_url: "https://meet.google.com/abc-defg-hij",
    google_calendar_event_id: null,
    google_calendar_sync_status: "not_connected",
    cancelled_at: null,
    cancelled_by: null,
    completed_at: null,
    created_by: "user-1",
    created_at: "2026-12-26T00:00:00.000Z",
    updated_at: "2026-12-26T01:00:00.000Z",
    studentName: "Ada Lovelace",
    githubUsername: "adalovelace",
    organizationName: "FOSSASIA",
    ...overrides,
  }
}

function renderDialog(
  value: MentorMeetingView | null,
  options: {
    readOnly?: boolean
    studentPath?: string | null
    onEdit?: () => void
    onCancel?: () => void
    onComplete?: () => void
    onRetryGoogle?: () => void
  } = {},
) {
  return render(
    <MemoryRouter>
      <MeetingDetailDialog
        meeting={value}
        readOnly={options.readOnly}
        studentPath={options.studentPath ?? "/mentor/organizations/org-1/students/student-1"}
        onOpenChange={vi.fn()}
        onEdit={options.onEdit}
        onCancel={options.onCancel}
        onComplete={options.onComplete}
        onRetryGoogle={options.onRetryGoogle}
      />
    </MemoryRouter>,
  )
}

describe("MeetingDetailDialog", () => {
  it("shows labeled meeting details without created or updated metadata", () => {
    renderDialog(meeting())

    expect(screen.getByRole("heading", { name: "1:1 session with Ada Lovelace" })).toBeInTheDocument()
    expect(screen.getByText("Ada Lovelace · @adalovelace")).toBeInTheDocument()
    expect(screen.getByText("Date:")).toBeInTheDocument()
    expect(screen.getByText("28 Dec 2027")).toBeInTheDocument()
    expect(screen.getByText("Time:")).toBeInTheDocument()
    expect(screen.getByText("10:00 – 10:30")).toBeInTheDocument()
    expect(screen.getByText("Duration:")).toBeInTheDocument()
    expect(screen.getByText("30 min")).toBeInTheDocument()
    expect(screen.getByText("Timezone:")).toBeInTheDocument()
    expect(screen.getByText("Asia/Kolkata")).toBeInTheDocument()
    expect(screen.getByText("Organization:")).toBeInTheDocument()
    expect(screen.getByText("FOSSASIA")).toBeInTheDocument()
    expect(screen.getByText("Upcoming")).toBeInTheDocument()
    expect(screen.getByText("Agenda")).toBeInTheDocument()
    expect(screen.getByText("Review the first pull request.")).toBeInTheDocument()
    expect(screen.getByText("Meeting link")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Join meeting" })).toHaveAttribute(
      "href",
      "https://meet.google.com/abc-defg-hij",
    )
    expect(screen.getByRole("link", { name: "Open student" })).toHaveAttribute(
      "href",
      "/mentor/organizations/org-1/students/student-1",
    )
    expect(screen.queryByText("Created:")).not.toBeInTheDocument()
    expect(screen.queryByText("Last updated:")).not.toBeInTheDocument()
    expect(screen.queryByText("Google Calendar:")).not.toBeInTheDocument()
    expect(screen.queryByText("https://meet.google.com/abc-defg-hij")).not.toBeInTheDocument()
  })

  it("shows empty agenda and meeting-link states", () => {
    renderDialog(meeting({ description: null, meeting_url: null }))

    expect(screen.getByText("No agenda")).toBeInTheDocument()
    expect(screen.getByText("No meeting link")).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "Join meeting" })).not.toBeInTheDocument()
  })

  it("keeps mentor actions and hides them in the admin read-only view", async () => {
    const onEdit = vi.fn()
    const { rerender } = renderDialog(meeting(), { onEdit })

    await userEvent.click(screen.getByRole("button", { name: "Edit" }))
    expect(onEdit).toHaveBeenCalledTimes(1)
    expect(screen.getByRole("button", { name: "Cancel meeting" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Mark completed" })).not.toBeInTheDocument()

    rerender(
      <MemoryRouter>
        <MeetingDetailDialog
          meeting={meeting()}
          readOnly
          studentPath="/mentors/mentor-1/students/student-1"
          onOpenChange={vi.fn()}
        />
      </MemoryRouter>,
    )

    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Cancel meeting" })).not.toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Open student" })).toHaveAttribute(
      "href",
      "/mentors/mentor-1/students/student-1",
    )
  })

  it("offers complete and Google retry only when those actions apply", () => {
    renderDialog(
      meeting({
        start_at: "2026-12-01T04:30:00.000Z",
        end_at: "2026-12-01T05:00:00.000Z",
        google_calendar_sync_status: "failed",
      }),
    )

    expect(screen.getByText("Past")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Mark completed" })).toBeInTheDocument()
    expect(screen.getByText("Google Calendar sync failed.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Retry Google Calendar" })).toBeInTheDocument()
  })

  it("lists every student organization name for an All orgs meeting", () => {
    renderDialog(
      meeting({
        organization_id: null,
        organizationName: "FOSSASIA, NumFOCUS",
      }),
      { studentPath: "/mentor/students/student-1" },
    )

    expect(screen.getByText("Organization:")).toBeInTheDocument()
    expect(screen.getByText("FOSSASIA, NumFOCUS")).toBeInTheDocument()
    expect(screen.queryByText("All orgs")).not.toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Open student" })).toHaveAttribute(
      "href",
      "/mentor/students/student-1",
    )
  })

  it("does not show the completed timestamp on a completed meeting", () => {
    renderDialog(
      meeting({
        status: "completed",
        completed_at: "2026-12-26T18:39:14.241Z",
      }),
    )

    expect(screen.getByText("Completed")).toBeInTheDocument()
    expect(screen.queryByText("Completed:")).not.toBeInTheDocument()
    expect(screen.queryByText("27 Dec 2026 00:09")).not.toBeInTheDocument()
  })
})
