import { useMemo, useState } from "react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  DEFAULT_MEETING_AGENDA,
  DEFAULT_MEETING_TIMEZONE,
  addMinutesToTime,
  defaultMeetingTitle,
  durationMinutes,
  zonedDateTimeToUtc,
  zonedParts,
} from "@/lib/meeting-calendar"
import {
  ALL_MEETING_ORGS,
  NO_MEETING_ORG,
  type CalendarStudentOption,
  type MentorMeetingView,
} from "@/types/meetings"

const DURATIONS = [30, 45, 60]
const HOURS = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0"))
const MINUTES = Array.from({ length: 60 }, (_, minute) => String(minute).padStart(2, "0"))

function splitTime(value: string): { hour: string; minute: string } {
  const [hour = "00", minute = "00"] = value.split(":")
  return {
    hour: hour.padStart(2, "0"),
    minute: minute.padStart(2, "0"),
  }
}

function Time24Select({
  id,
  label,
  value,
  onChange,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
}) {
  const { hour, minute } = splitTime(value)
  const minuteOptions = MINUTES.includes(minute) ? MINUTES : [...MINUTES, minute].sort()

  return (
    <div className="flex items-center gap-2">
      <select
        id={id}
        aria-label={`${label} hour`}
        className="h-9 min-w-0 flex-1 rounded-md border bg-background px-3 text-sm"
        value={hour}
        onChange={(event) => onChange(`${event.target.value}:${minute}`)}
      >
        {HOURS.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
      <span className="text-sm text-muted-foreground">:</span>
      <select
        id={`${id}-minute`}
        aria-label={`${label} minute`}
        className="h-9 min-w-0 flex-1 rounded-md border bg-background px-3 text-sm"
        value={minute}
        onChange={(event) => onChange(`${hour}:${event.target.value}`)}
      >
        {minuteOptions.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </div>
  )
}

export type MeetingFormValues = {
  studentId: string
  organizationId: string
  title: string
  description: string
  date: string
  startTime: string
  endTime: string
  timezone: string
  meetingUrl: string
}

export function MeetingFormDialog({
  open,
  students,
  meeting,
  initialDate,
  initialTime,
  initialStudentId,
  initialOrganizationId,
  defaultMeetingUrl,
  conflictMessage,
  saving,
  onOpenChange,
  onSubmit,
}: {
  open: boolean
  students: CalendarStudentOption[]
  meeting?: MentorMeetingView | null
  initialDate?: string
  initialTime?: string
  initialStudentId?: string
  initialOrganizationId?: string
  defaultMeetingUrl?: string | null
  conflictMessage?: string | null
  saving: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (values: MeetingFormValues) => Promise<void>
}) {
  const [values, setValues] = useState<MeetingFormValues>(() =>
    emptyValues(
      students,
      initialDate,
      initialTime,
      initialStudentId,
      initialOrganizationId,
      meeting,
      defaultMeetingUrl,
    ),
  )

  const selectedStudent = students.find((student) => student.studentId === values.studentId)
  const additionalOnly = Boolean(selectedStudent?.additional && !selectedStudent.organizationStudent)
  const duration = useMemo(() => {
    if (!values.date || !values.startTime || !values.endTime) {
      return 0
    }
    return durationMinutes(
      zonedDateTimeToUtc(values.date, values.startTime, values.timezone).toISOString(),
      zonedDateTimeToUtc(values.date, values.endTime, values.timezone).toISOString(),
    )
  }, [values.date, values.endTime, values.startTime, values.timezone])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{meeting ? "Edit meeting" : "Schedule a meeting"}</DialogTitle>
          <DialogDescription>
            Meetings stay linked to one student. Choose a mapped organization, All orgs, or no organization for an additional student.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            void onSubmit(values)
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="meeting-student">Student</Label>
            <select
              id="meeting-student"
              className="h-9 rounded-md border bg-background px-3 text-sm"
              value={values.studentId}
              disabled={Boolean(meeting)}
              onChange={(event) => {
                const student = students.find((item) => item.studentId === event.target.value)
                setValues((current) => ({
                  ...current,
                  studentId: event.target.value,
                  organizationId:
                    student?.additional && !student.organizationStudent
                      ? NO_MEETING_ORG
                      : student?.organizations.length === 1
                        ? student.organizations[0].organizationId
                        : "",
                  title: student ? defaultMeetingTitle(student.studentName) : current.title,
                }))
              }}
            >
              <option value="">Select a student</option>
              {students.map((student) => (
                <option key={student.studentId} value={student.studentId}>
                  {student.additional && !student.organizationStudent
                    ? `${student.studentName} (Additional student)`
                    : student.studentName}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="meeting-organization">Organization</Label>
            <select
              id="meeting-organization"
              className="h-9 rounded-md border bg-background px-3 text-sm"
              value={values.organizationId}
              disabled={Boolean(meeting) || !selectedStudent}
              onChange={(event) => setValues((current) => ({ ...current, organizationId: event.target.value }))}
            >
              <option value="">Select an organization</option>
              {additionalOnly ? <option value={NO_MEETING_ORG}>No organization</option> : null}
              {selectedStudent && !additionalOnly ? <option value={ALL_MEETING_ORGS}>All orgs</option> : null}
              {(selectedStudent?.organizations ?? []).map((organization) => (
                <option key={organization.organizationId} value={organization.organizationId}>
                  {organization.organizationName}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="meeting-title">Title</Label>
            <Input
              id="meeting-title"
              value={values.title}
              onChange={(event) => setValues((current) => ({ ...current, title: event.target.value }))}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="meeting-date">Date</Label>
              <Input
                id="meeting-date"
                type="date"
                value={values.date}
                onChange={(event) => setValues((current) => ({ ...current, date: event.target.value }))}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="meeting-timezone">Timezone</Label>
              <Input
                id="meeting-timezone"
                value={values.timezone}
                onChange={(event) => setValues((current) => ({ ...current, timezone: event.target.value }))}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="meeting-start">Start time (24 hours format)</Label>
              <Time24Select
                id="meeting-start"
                label="Start time"
                value={values.startTime}
                onChange={(startTime) =>
                  setValues((current) => ({
                    ...current,
                    startTime,
                    endTime: addMinutesToTime(startTime, duration || 30),
                  }))
                }
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="meeting-end">End time</Label>
              <Time24Select
                id="meeting-end"
                label="End time"
                value={values.endTime}
                onChange={(endTime) => setValues((current) => ({ ...current, endTime }))}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {DURATIONS.map((minutes) => (
              <Button
                key={minutes}
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setValues((current) => ({
                    ...current,
                    endTime: addMinutesToTime(current.startTime, minutes),
                  }))
                }
              >
                {minutes} min
              </Button>
            ))}
            <p className="self-center text-xs text-muted-foreground">{duration} minutes</p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="meeting-description">Agenda</Label>
            <Textarea
              id="meeting-description"
              value={values.description}
              onChange={(event) => setValues((current) => ({ ...current, description: event.target.value }))}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="meeting-url">Google Meet link</Label>
            <Input
              id="meeting-url"
              value={values.meetingUrl}
              placeholder="https://meet.google.com/..."
              onChange={(event) => setValues((current) => ({ ...current, meetingUrl: event.target.value }))}
            />
          </div>
          {conflictMessage ? <p className="text-sm text-destructive">{conflictMessage}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : meeting ? "Save meeting" : "Create meeting"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function emptyValues(
  students: CalendarStudentOption[],
  initialDate?: string,
  initialTime?: string,
  initialStudentId?: string,
  initialOrganizationId?: string,
  meeting?: MentorMeetingView | null,
  defaultMeetingUrl?: string | null,
): MeetingFormValues {
  if (meeting) {
    const start = zonedParts(meeting.start_at, meeting.timezone)
    const end = zonedParts(meeting.end_at, meeting.timezone)
    return {
      studentId: meeting.student_id,
      organizationId:
        meeting.organization_id ??
        (students.find((student) => student.studentId === meeting.student_id)?.additional &&
        !students.find((student) => student.studentId === meeting.student_id)?.organizationStudent
          ? NO_MEETING_ORG
          : ALL_MEETING_ORGS),
      title: meeting.title,
      description: meeting.description ?? "",
      date: start.isoDate,
      startTime: `${String(start.hour).padStart(2, "0")}:${String(start.minute).padStart(2, "0")}`,
      endTime: `${String(end.hour).padStart(2, "0")}:${String(end.minute).padStart(2, "0")}`,
      timezone: meeting.timezone,
      meetingUrl: meeting.meeting_url ?? "",
    }
  }
  const student = students.find((item) => item.studentId === initialStudentId) ?? students[0]
  const startTime = initialTime ?? "10:00"
  const organizations = student?.organizations ?? []
  const additionalOnly = Boolean(student?.additional && !student.organizationStudent)
  const organizationId =
    initialOrganizationId === ALL_MEETING_ORGS
      ? ALL_MEETING_ORGS
      : initialOrganizationId === NO_MEETING_ORG || (additionalOnly && !initialOrganizationId)
        ? NO_MEETING_ORG
        : initialOrganizationId && organizations.some((organization) => organization.organizationId === initialOrganizationId)
          ? initialOrganizationId
          : organizations.length === 1
            ? organizations[0].organizationId
            : additionalOnly
              ? NO_MEETING_ORG
              : ""
  return {
    studentId: student?.studentId ?? "",
    organizationId,
    title: student ? defaultMeetingTitle(student.studentName) : "",
    description: DEFAULT_MEETING_AGENDA,
    date: initialDate ?? zonedParts(new Date(), DEFAULT_MEETING_TIMEZONE).isoDate,
    startTime,
    endTime: addMinutesToTime(startTime, 30),
    timezone: DEFAULT_MEETING_TIMEZONE,
    meetingUrl: defaultMeetingUrl?.trim() ?? "",
  }
}
