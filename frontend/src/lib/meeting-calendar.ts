export const DEFAULT_MEETING_TIMEZONE = "Asia/Kolkata"
export const CALENDAR_SLOT_MINUTES = 30
export const CALENDAR_DEFAULT_SCROLL_HOUR = 12
export const CALENDAR_PX_PER_HOUR = 64

export function calendarHourOffset(hour: number, startHour = CALENDAR_DEFAULT_SCROLL_HOUR): number {
  return (hour - startHour + 24) % 24
}

export function calendarMinuteOffset(totalMinutes: number, startHour = CALENDAR_DEFAULT_SCROLL_HOUR): number {
  return (totalMinutes - startHour * 60 + 24 * 60) % (24 * 60)
}

const STUDENT_COLORS = [
  { background: "rgba(59, 130, 246, 0.18)", border: "rgba(37, 99, 235, 0.45)", text: "#1e3a8a" },
  { background: "rgba(16, 185, 129, 0.18)", border: "rgba(5, 150, 105, 0.45)", text: "#065f46" },
  { background: "rgba(245, 158, 11, 0.20)", border: "rgba(217, 119, 6, 0.45)", text: "#92400e" },
  { background: "rgba(168, 85, 247, 0.18)", border: "rgba(147, 51, 234, 0.45)", text: "#6b21a8" },
  { background: "rgba(244, 63, 94, 0.16)", border: "rgba(225, 29, 72, 0.40)", text: "#9f1239" },
  { background: "rgba(14, 165, 233, 0.18)", border: "rgba(2, 132, 199, 0.45)", text: "#075985" },
  { background: "rgba(132, 204, 22, 0.20)", border: "rgba(101, 163, 13, 0.45)", text: "#3f6212" },
  { background: "rgba(249, 115, 22, 0.18)", border: "rgba(234, 88, 12, 0.45)", text: "#9a3412" },
] as const

export type StudentCalendarColor = (typeof STUDENT_COLORS)[number]

export type ZonedParts = {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  weekday: string
  isoDate: string
}

export function studentCalendarColor(studentId: string): StudentCalendarColor {
  let hash = 0
  for (let index = 0; index < studentId.length; index += 1) {
    hash = (hash * 31 + studentId.charCodeAt(index)) >>> 0
  }
  return STUDENT_COLORS[hash % STUDENT_COLORS.length]
}

export function defaultMeetingTitle(studentName: string): string {
  return `1:1 session with ${studentName}`
}

export const DEFAULT_MEETING_AGENDA = "general meetup to review open source activity."

export function zonedParts(value: Date | string, timeZone: string): ZonedParts {
  const date = typeof value === "string" ? new Date(value) : value
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  })
  const parts = Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]))
  const year = Number(parts.year)
  const month = Number(parts.month)
  const day = Number(parts.day)
  return {
    year,
    month,
    day,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    weekday: parts.weekday ?? "",
    isoDate: `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
  }
}

export function zonedDateTimeToUtc(isoDate: string, time: string, timeZone: string): Date {
  const [year, month, day] = isoDate.split("-").map(Number)
  const [hour, minute] = time.split(":").map(Number)
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0)
  const guessParts = zonedParts(new Date(utcGuess), timeZone)
  const guessedAsUtc = Date.UTC(
    guessParts.year,
    guessParts.month - 1,
    guessParts.day,
    guessParts.hour,
    guessParts.minute,
    0,
  )
  return new Date(utcGuess - (guessedAsUtc - utcGuess))
}

export function addCalendarDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number)
  const next = new Date(Date.UTC(year, month - 1, day + days))
  return next.toISOString().slice(0, 10)
}

export function startOfWeekMonday(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number)
  const utc = new Date(Date.UTC(year, month - 1, day))
  const weekday = utc.getUTCDay()
  const offset = weekday === 0 ? -6 : 1 - weekday
  return addCalendarDays(isoDate, offset)
}

export function weekDates(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addCalendarDays(weekStart, index))
}

export function addCalendarMonths(isoDate: string, months: number): string {
  const [year, month, day] = isoDate.split("-").map(Number)
  const next = new Date(Date.UTC(year, month - 1 + months, 1))
  const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate()
  const clampedDay = Math.min(day, lastDay)
  return `${String(next.getUTCFullYear()).padStart(4, "0")}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`
}

export function monthGridDates(isoDate: string): string[] {
  const monthStart = `${isoDate.slice(0, 7)}-01`
  const gridStart = startOfWeekMonday(monthStart)
  return Array.from({ length: 42 }, (_, index) => addCalendarDays(gridStart, index))
}

export function formatMonthYear(isoDate: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    month: "long",
    year: "numeric",
  }).format(zonedDateTimeToUtc(`${isoDate.slice(0, 7)}-01`, "12:00", timeZone))
}

export function formatWeekRange(weekStart: string, timeZone: string): string {
  const start = zonedDateTimeToUtc(weekStart, "12:00", timeZone)
  const end = zonedDateTimeToUtc(addCalendarDays(weekStart, 6), "12:00", timeZone)
  return `${formatZonedDate(start.toISOString(), timeZone)} – ${formatZonedDate(end.toISOString(), timeZone)}`
}

export function formatZonedTime(value: string, timeZone: string): string {
  const parts = zonedParts(value, timeZone)
  return `${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}`
}

export function formatZonedDate(value: string, timeZone: string): string {
  const parts = zonedParts(value, timeZone)
  return `${String(parts.day).padStart(2, "0")}/${String(parts.month).padStart(2, "0")}/${String(parts.year).padStart(4, "0")}`
}

export function formatZonedDateTime(value: string, timeZone: string): string {
  return `${formatZonedDate(value, timeZone)} ${formatZonedTime(value, timeZone)}`
}

export function durationMinutes(startAt: string, endAt: string): number {
  return Math.max(0, Math.round((Date.parse(endAt) - Date.parse(startAt)) / 60000))
}

export function addMinutesToTime(time: string, minutes: number): string {
  const [hour, minute] = time.split(":").map(Number)
  const total = hour * 60 + minute + minutes
  const wrapped = ((total % (24 * 60)) + 24 * 60) % (24 * 60)
  return `${String(Math.floor(wrapped / 60)).padStart(2, "0")}:${String(wrapped % 60).padStart(2, "0")}`
}

export function isHeldMentorMeeting(
  meeting: { end_at: string; status: string },
  now = new Date(),
): boolean {
  if (meeting.status === "cancelled") {
    return false
  }
  if (meeting.status === "completed") {
    return true
  }
  return Date.parse(meeting.end_at) <= now.getTime()
}

export function lastHeldMentorMeeting<T extends { start_at: string; end_at: string; status: string }>(
  meetings: T[],
  now = new Date(),
): T | null {
  const held = meetings.filter((meeting) => isHeldMentorMeeting(meeting, now))
  held.sort((left, right) => Date.parse(right.start_at) - Date.parse(left.start_at))
  return held[0] ?? null
}

export function meetsTakenCount(
  meetings: Array<{ end_at: string; status: string }>,
  now = new Date(),
): number {
  return meetings.filter((meeting) => isHeldMentorMeeting(meeting, now)).length
}

export function meetingDisplayStatus(
  meeting: { status: string; end_at: string },
  now = new Date(),
): "Upcoming" | "Past" | "Completed" | "Cancelled" {
  if (meeting.status === "cancelled") {
    return "Cancelled"
  }
  if (meeting.status === "completed") {
    return "Completed"
  }
  return Date.parse(meeting.end_at) > now.getTime() ? "Upcoming" : "Past"
}

export function meetingsOverlap(
  left: { start_at: string; end_at: string; status?: string },
  right: { start_at: string; end_at: string; status?: string },
): boolean {
  if (left.status === "cancelled" || right.status === "cancelled") {
    return false
  }
  return Date.parse(left.start_at) < Date.parse(right.end_at) && Date.parse(right.start_at) < Date.parse(left.end_at)
}

export type PositionedMeeting<T> = T & {
  column: number
  columnCount: number
  top: number
  height: number
}

export function positionMeetingsForDay<T extends { start_at: string; end_at: string }>(
  meetings: T[],
  isoDate: string,
  timeZone: string,
  hourStart = CALENDAR_DEFAULT_SCROLL_HOUR,
): Array<PositionedMeeting<T>> {
  const dayMeetings = meetings
    .filter((meeting) => zonedParts(meeting.start_at, timeZone).isoDate === isoDate)
    .sort((left, right) => Date.parse(left.start_at) - Date.parse(right.start_at))

  const positioned: Array<PositionedMeeting<T>> = []
  const active: Array<PositionedMeeting<T>> = []

  for (const meeting of dayMeetings) {
    const start = zonedParts(meeting.start_at, timeZone)
    const end = zonedParts(meeting.end_at, timeZone)
    const startMinutes = start.hour * 60 + start.minute
    const endMinutes = Math.max(startMinutes + CALENDAR_SLOT_MINUTES, end.hour * 60 + end.minute)
    const current: PositionedMeeting<T> = {
      ...meeting,
      column: 0,
      columnCount: 1,
      top: (calendarMinuteOffset(startMinutes, hourStart) / 60) * CALENDAR_PX_PER_HOUR,
      height: Math.max(CALENDAR_PX_PER_HOUR / 2, ((endMinutes - startMinutes) / 60) * CALENDAR_PX_PER_HOUR),
    }

    for (let index = active.length - 1; index >= 0; index -= 1) {
      if (Date.parse(active[index].end_at) <= Date.parse(meeting.start_at)) {
        active.splice(index, 1)
      }
    }

    const used = new Set(active.map((item) => item.column))
    let column = 0
    while (used.has(column)) {
      column += 1
    }
    current.column = column
    active.push(current)
    const columnCount = Math.max(...active.map((item) => item.column)) + 1
    for (const item of active) {
      item.columnCount = Math.max(item.columnCount, columnCount)
    }
    positioned.push(current)
  }

  return positioned
}

export function minutesFromSlotClick(
  offsetY: number,
  hourStart = CALENDAR_DEFAULT_SCROLL_HOUR,
): number {
  const rawOffset = Math.floor((offsetY / CALENDAR_PX_PER_HOUR) * 60)
  const maxOffset = 24 * 60 - CALENDAR_SLOT_MINUTES
  const snappedOffset = Math.max(
    0,
    Math.min(maxOffset, Math.floor(rawOffset / CALENDAR_SLOT_MINUTES) * CALENDAR_SLOT_MINUTES),
  )
  return (hourStart * 60 + snappedOffset) % (24 * 60)
}

export function timeFromMinutes(totalMinutes: number): string {
  return `${String(Math.floor(totalMinutes / 60)).padStart(2, "0")}:${String(totalMinutes % 60).padStart(2, "0")}`
}
