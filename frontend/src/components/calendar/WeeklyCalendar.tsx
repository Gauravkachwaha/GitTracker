import { useState, type ReactNode } from "react"

import { Button } from "@/components/ui/button"
import {
  CALENDAR_DEFAULT_SCROLL_HOUR,
  CALENDAR_PX_PER_HOUR,
  addCalendarMonths,
  calendarHourOffset,
  formatMonthYear,
  formatWeekRange,
  formatZonedTime,
  minutesFromSlotClick,
  monthGridDates,
  positionMeetingsForDay,
  studentCalendarColor,
  timeFromMinutes,
  weekDates,
  zonedParts,
} from "@/lib/meeting-calendar"
import type { MentorMeetingView } from "@/types/meetings"

const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
const MINI_WEEKDAY_LABELS = ["M", "T", "W", "T", "F", "S", "S"]
const CALENDAR_HOURS = Array.from({ length: 24 }, (_, index) => (CALENDAR_DEFAULT_SCROLL_HOUR + index) % 24)

export function WeeklyCalendar({
  weekStart,
  timeZone,
  meetings,
  readOnly = false,
  actions,
  onPreviousWeek,
  onNextWeek,
  onToday,
  onSelectDate,
  onSelectSlot,
  onSelectMeeting,
}: {
  weekStart: string
  timeZone: string
  meetings: MentorMeetingView[]
  readOnly?: boolean
  actions?: ReactNode
  onPreviousWeek: () => void
  onNextWeek: () => void
  onToday: () => void
  onSelectDate?: (isoDate: string) => void
  onSelectSlot?: (isoDate: string, time: string) => void
  onSelectMeeting: (meeting: MentorMeetingView) => void
}) {
  const days = weekDates(weekStart)
  const today = zonedParts(new Date(), timeZone).isoDate
  const gridHeight = 24 * CALENDAR_PX_PER_HOUR
  const legendStudents = [
    ...new Map(meetings.map((meeting) => [meeting.student_id, meeting.studentName])).entries(),
  ]
  const [monthDate, setMonthDate] = useState(weekStart)
  const [seenWeekStart, setSeenWeekStart] = useState(weekStart)
  if (weekStart !== seenWeekStart) {
    setSeenWeekStart(weekStart)
    setMonthDate(weekStart)
  }
  const monthDays = monthGridDates(monthDate)
  const visibleDays = new Set(days)

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
      <aside className="flex w-full shrink-0 flex-col gap-3 lg:w-52" data-testid="calendar-sidebar">
        {actions ? <div className="flex flex-col gap-2">{actions}</div> : null}
        <div className="flex flex-col gap-2">
          <Button type="button" variant="outline" className="w-full" onClick={onPreviousWeek}>
            Previous week
          </Button>
          <Button type="button" variant="outline" className="w-full" onClick={onToday}>
            Today
          </Button>
          <Button type="button" variant="outline" className="w-full" onClick={onNextWeek}>
            Next week
          </Button>
        </div>

        <div className="rounded-xl border bg-background p-2">
          <div className="mb-2 flex items-center justify-between gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2"
              onClick={() => setMonthDate((current) => addCalendarMonths(current, -1))}
            >
              ‹
            </Button>
            <p className="text-xs font-medium">{formatMonthYear(monthDate, timeZone)}</p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2"
              onClick={() => setMonthDate((current) => addCalendarMonths(current, 1))}
            >
              ›
            </Button>
          </div>
          <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] text-muted-foreground">
            {MINI_WEEKDAY_LABELS.map((label, index) => (
              <span key={`${label}-${index}`}>{label}</span>
            ))}
          </div>
          <div className="mt-1 grid grid-cols-7 gap-0.5">
            {monthDays.map((day) => {
              const inMonth = day.slice(0, 7) === monthDate.slice(0, 7)
              const inWeek = visibleDays.has(day)
              return (
                <button
                  key={day}
                  type="button"
                  className={`h-6 rounded text-[11px] ${
                    day === today
                      ? "bg-foreground text-background"
                      : inWeek
                        ? "bg-muted font-medium"
                        : inMonth
                          ? "hover:bg-muted/70"
                          : "text-muted-foreground/60 hover:bg-muted/50"
                  }`}
                  onClick={() => onSelectDate?.(day)}
                >
                  {Number(day.slice(8))}
                </button>
              )
            })}
          </div>
        </div>

        {legendStudents.length > 0 ? (
          <div className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            {legendStudents.map(([studentId, studentName]) => {
              const color = studentCalendarColor(studentId)
              return (
                <span key={studentId} className="inline-flex items-center gap-1.5">
                  <span
                    className="size-2.5 rounded-full border"
                    style={{ background: color.background, borderColor: color.border }}
                  />
                  {studentName}
                </span>
              )
            })}
          </div>
        ) : null}
      </aside>

      <div className="min-w-0 flex-1 space-y-2">
        <p className="text-sm font-medium">{formatWeekRange(weekStart, timeZone)}</p>
        <div className="overflow-x-auto rounded-xl border bg-background">
          <div className="min-w-[560px]">
            <div className="grid grid-cols-[48px_repeat(7,minmax(0,1fr))] border-b">
              <div />
              {days.map((day, index) => (
                <div
                  key={day}
                  className={`border-l px-1 py-1.5 text-center text-xs ${day === today ? "bg-muted/60 font-medium" : ""}`}
                >
                  <p>{WEEKDAY_LABELS[index]}</p>
                  <p className={day === today ? "font-medium" : "text-muted-foreground"}>{day.slice(8)}</p>
                </div>
              ))}
            </div>
            <div
              className="max-h-[min(32rem,calc(100dvh-14rem))] overflow-y-auto"
              data-testid="calendar-time-grid"
            >
              <div className="grid grid-cols-[48px_repeat(7,minmax(0,1fr))]" style={{ height: gridHeight }}>
                <div className="relative">
                  {CALENDAR_HOURS.map((hour) => (
                    <div
                      key={hour}
                      className="absolute right-1.5 text-[10px] text-muted-foreground"
                      style={{ top: calendarHourOffset(hour) * CALENDAR_PX_PER_HOUR }}
                    >
                      {`${String(hour).padStart(2, "0")}:00`}
                    </div>
                  ))}
                  <div
                    className="absolute right-1.5 text-[10px] text-muted-foreground"
                    style={{ top: gridHeight - 14 }}
                  >
                    {`${String(CALENDAR_DEFAULT_SCROLL_HOUR).padStart(2, "0")}:00`}
                  </div>
                </div>
                {days.map((day) => {
                  const positioned = positionMeetingsForDay(meetings, day, timeZone)
                  return (
                    <div
                      key={day}
                      className={`relative border-l ${day === today ? "bg-muted/20" : ""}`}
                      onClick={(event) => {
                        if (readOnly || !onSelectSlot) {
                          return
                        }
                        const bounds = event.currentTarget.getBoundingClientRect()
                        const minutes = minutesFromSlotClick(
                          event.clientY - bounds.top + event.currentTarget.scrollTop,
                        )
                        onSelectSlot(day, timeFromMinutes(minutes))
                      }}
                    >
                      {CALENDAR_HOURS.map((hour) => (
                        <div
                          key={hour}
                          className="relative border-t border-border/70"
                          style={{ height: CALENDAR_PX_PER_HOUR }}
                        >
                          <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-border/40" />
                        </div>
                      ))}
                      {positioned.map((meeting) => {
                        const color = studentCalendarColor(meeting.student_id)
                        const width = `calc(${100 / meeting.columnCount}% - 4px)`
                        return (
                          <button
                            key={meeting.id}
                            type="button"
                            className="absolute overflow-hidden rounded-md border px-1.5 py-0.5 text-left text-[11px] leading-4 text-foreground"
                            style={{
                              top: meeting.top,
                              height: meeting.height,
                              left: `calc(${(meeting.column / meeting.columnCount) * 100}% + 2px)`,
                              width,
                              background: color.background,
                              borderColor: color.border,
                              opacity: meeting.status === "cancelled" ? 0.55 : 1,
                            }}
                            onClick={(event) => {
                              event.stopPropagation()
                              onSelectMeeting(meeting)
                            }}
                          >
                            <p className="truncate font-medium">
                              {formatZonedTime(meeting.start_at, timeZone)} {meeting.title}
                            </p>
                            {meeting.height >= 44 ? <p className="truncate">{meeting.studentName}</p> : null}
                          </button>
                        )
                      })}
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
