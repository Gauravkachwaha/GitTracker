import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

import { WeeklyCalendar } from "@/components/calendar/WeeklyCalendar"
import { CALENDAR_PX_PER_HOUR } from "@/lib/meeting-calendar"
import type { MentorMeetingView } from "@/types/meetings"

const meeting: MentorMeetingView = {
  id: "meeting-1",
  mentor_id: "mentor-1",
  student_id: "student-1",
  organization_id: "org-1",
  title: "1:1 session with Ada Lovelace",
  description: null,
  start_at: "2026-12-21T06:30:00.000Z",
  end_at: "2026-12-21T07:00:00.000Z",
  timezone: "Asia/Kolkata",
  status: "scheduled",
  meeting_url: null,
  google_calendar_event_id: null,
  google_calendar_sync_status: "not_connected",
  cancelled_at: null,
  cancelled_by: null,
  completed_at: null,
  created_by: "user-1",
  created_at: "2026-12-20T00:00:00.000Z",
  updated_at: "2026-12-20T00:00:00.000Z",
  studentName: "Ada Lovelace",
  githubUsername: "adalovelace",
  organizationName: "FOSSASIA",
}

describe("WeeklyCalendar", () => {
  it("starts at 12:00 and keeps every hour through the next 12:00", () => {
    render(
      <WeeklyCalendar
        weekStart="2026-12-21"
        timeZone="Asia/Kolkata"
        meetings={[]}
        onPreviousWeek={vi.fn()}
        onNextWeek={vi.fn()}
        onToday={vi.fn()}
        onSelectMeeting={vi.fn()}
      />,
    )

    const hourLabels = screen.getAllByText(/^\d{2}:00$/).map((node) => node.textContent)
    expect(hourLabels[0]).toBe("12:00")
    expect(hourLabels).toContain("00:00")
    expect(hourLabels).toContain("11:00")
    expect(hourLabels.at(-1)).toBe("12:00")
    expect(screen.queryByRole("button", { name: "Show full day" })).not.toBeInTheDocument()
    expect(screen.getByTestId("calendar-time-grid")).toHaveProperty("scrollTop", 0)
    expect(screen.getByTestId("calendar-sidebar")).toBeInTheDocument()
    expect(screen.getByText("December 2026")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Previous week" })).toBeInTheDocument()
  })

  it("gives a 30-minute meeting enough height to show the time and title", () => {
    render(
      <WeeklyCalendar
        weekStart="2026-12-21"
        timeZone="Asia/Kolkata"
        meetings={[meeting]}
        onPreviousWeek={vi.fn()}
        onNextWeek={vi.fn()}
        onToday={vi.fn()}
        onSelectMeeting={vi.fn()}
      />,
    )

    const card = screen.getByRole("button", { name: /12:00 1:1 session with Ada Lovelace/ })
    expect(card).toHaveStyle({ height: `${CALENDAR_PX_PER_HOUR / 2}px`, top: "0px" })
  })
})
