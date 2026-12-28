import { describe, expect, it } from "vitest"

import {
  CALENDAR_PX_PER_HOUR,
  DEFAULT_MEETING_AGENDA,
  calendarHourOffset,
  defaultMeetingTitle,
  formatMonthYear,
  formatWeekRange,
  formatZonedTime,
  monthGridDates,
  meetingDisplayStatus,
  meetingsOverlap,
  minutesFromSlotClick,
  positionMeetingsForDay,
  startOfWeekMonday,
  studentCalendarColor,
  weekDates,
  zonedDateTimeToUtc,
  zonedParts,
} from "@/lib/meeting-calendar"

describe("meeting calendar helpers", () => {
  it("assigns a stable color from the student id", () => {
    expect(studentCalendarColor("student-1")).toEqual(studentCalendarColor("student-1"))
    expect(studentCalendarColor("student-1")).not.toEqual(studentCalendarColor("student-2"))
  })

  it("builds the default meeting title from the student name", () => {
    expect(defaultMeetingTitle("Ada Lovelace")).toBe("1:1 session with Ada Lovelace")
    expect(DEFAULT_MEETING_AGENDA).toBe("general meetup to review open source activity.")
  })

  it("starts weeks on Monday and lists seven days", () => {
    expect(startOfWeekMonday("2026-12-26")).toBe("2026-12-21")
    expect(weekDates("2026-12-21")).toEqual([
      "2026-12-21",
      "2026-12-22",
      "2026-12-23",
      "2026-12-24",
      "2026-12-25",
      "2026-12-26",
      "2026-12-27",
    ])
    expect(formatWeekRange("2026-12-21", "Asia/Kolkata")).toContain("Dec")
    expect(formatMonthYear("2026-12-21", "Asia/Kolkata")).toBe("December 2026")
    expect(monthGridDates("2026-12-21")[0]).toBe("2026-11-30")
    expect(monthGridDates("2026-12-21")).toHaveLength(42)
  })

  it("formats meeting times in 24-hour clock", () => {
    expect(formatZonedTime("2026-12-28T04:30:00.000Z", "Asia/Kolkata")).toBe("10:00")
    expect(formatZonedTime("2026-12-28T16:45:00.000Z", "Asia/Kolkata")).toBe("22:15")
    expect(formatZonedTime("2026-12-27T18:30:00.000Z", "Asia/Kolkata")).toBe("00:00")
  })

  it("converts Asia/Kolkata local time to UTC", () => {
    const utc = zonedDateTimeToUtc("2026-12-28", "10:00", "Asia/Kolkata")
    expect(utc.toISOString()).toBe("2026-12-28T04:30:00.000Z")
    expect(zonedParts(utc, "Asia/Kolkata").hour).toBe(10)
  })

  it("does not treat cancelled meetings as conflicts", () => {
    expect(
      meetingsOverlap(
        { start_at: "2026-12-28T04:30:00.000Z", end_at: "2026-12-28T05:00:00.000Z", status: "scheduled" },
        { start_at: "2026-12-28T04:45:00.000Z", end_at: "2026-12-28T05:15:00.000Z", status: "cancelled" },
      ),
    ).toBe(false)
    expect(
      meetingsOverlap(
        { start_at: "2026-12-28T04:30:00.000Z", end_at: "2026-12-28T05:00:00.000Z" },
        { start_at: "2026-12-28T04:45:00.000Z", end_at: "2026-12-28T05:15:00.000Z" },
      ),
    ).toBe(true)
  })

  it("keeps past scheduled meetings pending until they are completed", () => {
    expect(
      meetingDisplayStatus(
        { status: "scheduled", end_at: "2026-12-20T05:00:00.000Z" },
        new Date("2026-12-26T00:00:00.000Z"),
      ),
    ).toBe("Past")
    expect(
      meetingDisplayStatus(
        { status: "completed", end_at: "2026-12-20T05:00:00.000Z" },
        new Date("2026-12-26T00:00:00.000Z"),
      ),
    ).toBe("Completed")
  })

  it("places overlapping meetings in separate columns", () => {
    const positioned = positionMeetingsForDay(
      [
        { id: "a", start_at: "2026-12-28T04:30:00.000Z", end_at: "2026-12-28T05:30:00.000Z" },
        { id: "b", start_at: "2026-12-28T05:00:00.000Z", end_at: "2026-12-28T06:00:00.000Z" },
      ],
      "2026-12-28",
      "Asia/Kolkata",
    )
    expect(positioned).toHaveLength(2)
    expect(positioned[0]?.column).not.toBe(positioned[1]?.column)
    expect(positioned[0]?.height).toBeGreaterThan(40)
  })

  it("sizes a 30-minute meeting to half an hour row", () => {
    const positioned = positionMeetingsForDay(
      [{ id: "a", start_at: "2026-12-28T04:30:00.000Z", end_at: "2026-12-28T05:00:00.000Z" }],
      "2026-12-28",
      "Asia/Kolkata",
    )
    expect(positioned[0]?.top).toBe(0)
    expect(positioned[0]?.height).toBe(CALENDAR_PX_PER_HOUR / 2)
    expect(calendarHourOffset(10)).toBe(0)
    expect(calendarHourOffset(9)).toBe(23)
    expect(minutesFromSlotClick(0)).toBe(10 * 60)
    expect(minutesFromSlotClick(23 * CALENDAR_PX_PER_HOUR)).toBe(9 * 60)
  })
})
