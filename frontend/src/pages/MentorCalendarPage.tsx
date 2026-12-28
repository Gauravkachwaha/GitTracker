import { useMemo, useState } from "react"
import { useSearchParams } from "react-router-dom"

import { MasterLinkDialog } from "@/components/calendar/MasterLinkDialog"
import { MeetingDetailDialog } from "@/components/calendar/MeetingDetailDialog"
import { MeetingFormDialog, type MeetingFormValues } from "@/components/calendar/MeetingFormDialog"
import { WeeklyCalendar } from "@/components/calendar/WeeklyCalendar"
import { EmptyState } from "@/components/layout/EmptyState"
import { ErrorState } from "@/components/layout/ErrorState"
import { LoadingBlock } from "@/components/layout/LoadingBlock"
import { PageHeader } from "@/components/layout/PageHeader"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/hooks/auth-context"
import { useAsync } from "@/hooks/useAsync"
import {
  DEFAULT_MEETING_TIMEZONE,
  addCalendarDays,
  meetingsOverlap,
  startOfWeekMonday,
  zonedDateTimeToUtc,
  zonedParts,
} from "@/lib/meeting-calendar"
import {
  cancelGoogleMeeting,
  disconnectGoogleCalendar,
  loadGoogleCalendarStatus,
  startGoogleCalendarConnect,
  syncMeetingToGoogle,
} from "@/services/mentor-google-calendar"
import { loadMentorCalendarAdditionalStudents } from "@/services/mentor-additional-students"
import {
  calendarStudentsFromGroups,
  cancelMentorMeeting,
  completeMentorMeeting,
  createMentorMeeting,
  listMentorMeetings,
  loadMentorDefaultMeetingUrl,
  mergeCalendarStudents,
  setMentorDefaultMeetingUrl,
  updateMentorMeeting,
} from "@/services/mentor-meetings"
import { loadMentorOrganizationDashboard } from "@/services/mentor-organization-workspace"
import { ALL_MEETING_ORGS, NO_MEETING_ORG, type MentorMeetingView } from "@/types/meetings"

export function MentorCalendarPage() {
  const { mentor } = useAuth()
  const [searchParams] = useSearchParams()
  const timeZone = DEFAULT_MEETING_TIMEZONE
  const [weekStart, setWeekStart] = useState(() => startOfWeekMonday(zonedParts(new Date(), timeZone).isoDate))
  const [formOpen, setFormOpen] = useState(Boolean(searchParams.get("student")))
  const [masterLinkOpen, setMasterLinkOpen] = useState(false)
  const [masterLinkSaving, setMasterLinkSaving] = useState(false)
  const [masterLinkError, setMasterLinkError] = useState<string | null>(null)
  const [editing, setEditing] = useState<MentorMeetingView | null>(null)
  const [selected, setSelected] = useState<MentorMeetingView | null>(null)
  const [slotDate, setSlotDate] = useState<string | undefined>()
  const [slotTime, setSlotTime] = useState<string | undefined>()
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(
    searchParams.get("google") === "connected" ? "Google Calendar connected." : null,
  )
  const [actionError, setActionError] = useState<string | null>(
    searchParams.get("google") === "error"
      ? "Google Calendar connection failed."
      : searchParams.get("google") === "unconfigured"
        ? "Google Calendar is not configured on the server."
        : null,
  )

  const state = useAsync(async () => {
    if (!mentor?.id) {
      return {
        meetings: [],
        students: [],
        google: { configured: false, connected: false, googleEmail: null },
        defaultMeetingUrl: null,
      }
    }
    const [dashboard, additionalStudents, meetings, google, defaultMeetingUrl] = await Promise.all([
      loadMentorOrganizationDashboard(mentor.id),
      loadMentorCalendarAdditionalStudents(mentor.id),
      listMentorMeetings(mentor.id),
      loadGoogleCalendarStatus(),
      loadMentorDefaultMeetingUrl(mentor.id),
    ])
    return {
      meetings,
      students: mergeCalendarStudents(
        calendarStudentsFromGroups(dashboard.organizationGroups),
        additionalStudents,
      ),
      google,
      defaultMeetingUrl,
    }
  }, mentor?.id ?? "mentor-calendar")

  const weekMeetings = useMemo(() => {
    const weekEnd = addCalendarDays(weekStart, 7)
    return (state.data?.meetings ?? []).filter((meeting) => {
      const day = zonedParts(meeting.start_at, timeZone).isoDate
      return day >= weekStart && day < weekEnd
    })
  }, [state.data?.meetings, timeZone, weekStart])

  async function saveMeeting(values: MeetingFormValues) {
    if (!values.studentId || !values.organizationId || !values.date || !values.startTime || !values.endTime) {
      setFormError("Student, organization, date, and time are required.")
      return
    }
    const startAt = zonedDateTimeToUtc(values.date, values.startTime, values.timezone).toISOString()
    const endAt = zonedDateTimeToUtc(values.date, values.endTime, values.timezone).toISOString()
    if (Date.parse(endAt) <= Date.parse(startAt)) {
      setFormError("Meeting end time must be later than the start time.")
      return
    }
    const conflict = (state.data?.meetings ?? []).find(
      (meeting) =>
        meeting.id !== editing?.id &&
        meetingsOverlap(meeting, { start_at: startAt, end_at: endAt, status: meeting.status }),
    )
    if (conflict) {
      setFormError(`This overlaps ${conflict.title} with ${conflict.studentName}. Adjust the time or cancel.`)
      return
    }

    setSaving(true)
    setFormError(null)
    try {
      const saved = editing
        ? await updateMentorMeeting({
            meetingId: editing.id,
            title: values.title,
            description: values.description,
            startAt,
            endAt,
            timezone: values.timezone,
            meetingUrl: values.meetingUrl,
          })
        : await createMentorMeeting({
            studentId: values.studentId,
            organizationId:
              values.organizationId === ALL_MEETING_ORGS || values.organizationId === NO_MEETING_ORG
                ? null
                : values.organizationId,
            title: values.title,
            description: values.description,
            startAt,
            endAt,
            timezone: values.timezone,
            meetingUrl: values.meetingUrl,
          })
      if (state.data?.google.connected) {
        const sync = await syncMeetingToGoogle(saved.id)
        if (!sync.synced) {
          setActionError(sync.error ?? "The meeting was saved, but Google Calendar sync failed.")
        } else {
          setNotice(editing ? "Meeting updated." : "Meeting created.")
        }
      } else {
        setNotice(editing ? "Meeting updated." : "Meeting created.")
      }
      setFormOpen(false)
      setEditing(null)
      state.reload()
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : "Unable to save the meeting.")
    } finally {
      setSaving(false)
    }
  }

  if (state.status === "loading") {
    return (
      <div className="space-y-6">
        <PageHeader title="Calendar" />
        <LoadingBlock rows={6} />
      </div>
    )
  }

  if (state.status === "error" || !state.data) {
    return (
      <div className="space-y-6">
        <PageHeader title="Calendar" />
        <ErrorState message={state.error ?? "Unable to load the calendar."} onRetry={state.reload} />
      </div>
    )
  }

  const calendarData = state.data

  return (
    <div className="space-y-6">
      <PageHeader title="Calendar" />

      {notice ? (
        <Alert>
          <AlertTitle>Saved</AlertTitle>
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}
      {actionError ? (
        <Alert variant="destructive">
          <AlertTitle>Calendar notice</AlertTitle>
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      ) : null}

      {calendarData.students.length === 0 ? (
        <EmptyState
          title="No students yet"
          description="Students appear here from assigned organizations or your additional mentoring list."
        />
      ) : null}

      <WeeklyCalendar
        weekStart={weekStart}
        timeZone={timeZone}
        meetings={weekMeetings}
        actions={
          <>
            <Button
              type="button"
              className="w-full"
              disabled={calendarData.students.length === 0}
              onClick={() => {
                setEditing(null)
                setSlotDate(undefined)
                setSlotTime(undefined)
                setFormError(null)
                setFormOpen(true)
              }}
            >
              Schedule meeting
            </Button>
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => {
                setMasterLinkError(null)
                setMasterLinkOpen(true)
              }}
            >
              {calendarData.defaultMeetingUrl ? "Master link" : "Create master link"}
            </Button>
            {calendarData.google.connected ? (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => {
                  void disconnectGoogleCalendar().then(() => {
                    setNotice("Google Calendar disconnected.")
                    state.reload()
                  })
                }}
              >
                Disconnect Google
              </Button>
            ) : calendarData.google.configured ? (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => {
                  void startGoogleCalendarConnect()
                    .then((url) => {
                      window.location.assign(url)
                    })
                    .catch((caught: unknown) => {
                      setActionError(caught instanceof Error ? caught.message : "Unable to connect Google Calendar.")
                    })
                }}
              >
                Connect Google Calendar
              </Button>
            ) : null}
          </>
        }
        onPreviousWeek={() => setWeekStart((current) => addCalendarDays(current, -7))}
        onNextWeek={() => setWeekStart((current) => addCalendarDays(current, 7))}
        onToday={() => setWeekStart(startOfWeekMonday(zonedParts(new Date(), timeZone).isoDate))}
        onSelectDate={(isoDate) => setWeekStart(startOfWeekMonday(isoDate))}
        onSelectSlot={(isoDate, time) => {
          if (calendarData.students.length === 0) {
            return
          }
          setEditing(null)
          setSlotDate(isoDate)
          setSlotTime(time)
          setFormError(null)
          setFormOpen(true)
        }}
        onSelectMeeting={setSelected}
      />

      {formOpen ? (
        <MeetingFormDialog
          key={`${editing?.id ?? "new"}-${slotDate ?? ""}-${slotTime ?? ""}-${searchParams.get("student") ?? ""}-${searchParams.get("organization") ?? ""}`}
          open={formOpen}
          students={calendarData.students}
          meeting={editing}
          initialDate={slotDate}
          initialTime={slotTime}
          initialStudentId={searchParams.get("student") ?? undefined}
          initialOrganizationId={searchParams.get("organization") ?? undefined}
          defaultMeetingUrl={calendarData.defaultMeetingUrl}
          conflictMessage={formError}
          saving={saving}
          onOpenChange={(open) => {
            setFormOpen(open)
            if (!open) {
              setEditing(null)
            }
          }}
          onSubmit={saveMeeting}
        />
      ) : null}

      {masterLinkOpen ? (
        <MasterLinkDialog
          key={calendarData.defaultMeetingUrl ?? "new-master-link"}
          open={masterLinkOpen}
          meetingUrl={calendarData.defaultMeetingUrl ?? ""}
          saving={masterLinkSaving}
          error={masterLinkError}
          onOpenChange={(open) => {
            setMasterLinkOpen(open)
            if (!open) {
              setMasterLinkError(null)
            }
          }}
          onSubmit={async (meetingUrl) => {
            const trimmed = meetingUrl.trim()
            if (trimmed.length > 2000) {
              setMasterLinkError("Meeting link must be 2000 characters or fewer.")
              return
            }
            setMasterLinkSaving(true)
            setMasterLinkError(null)
            try {
              await setMentorDefaultMeetingUrl(trimmed)
              setNotice(trimmed ? "Master link saved." : "Master link cleared.")
              setMasterLinkOpen(false)
              state.reload()
            } catch (caught) {
              setMasterLinkError(caught instanceof Error ? caught.message : "Unable to save the master link.")
            } finally {
              setMasterLinkSaving(false)
            }
          }}
        />
      ) : null}

      <MeetingDetailDialog
        meeting={selected}
        studentPath={
          selected
            ? selected.organization_id
              ? `/mentor/organizations/${selected.organization_id}/students/${selected.student_id}`
              : `/mentor/students/${selected.student_id}`
            : null
        }
        onOpenChange={(open) => {
          if (!open) {
            setSelected(null)
          }
        }}
        onEdit={() => {
          if (!selected) {
            return
          }
          setEditing(selected)
          setSelected(null)
          setFormOpen(true)
        }}
        onCancel={() => {
          if (!selected) {
            return
          }
          void cancelMentorMeeting(selected.id)
            .then(async () => {
              if (selected.google_calendar_event_id) {
                await cancelGoogleMeeting(selected.id)
              }
              setNotice("Meeting cancelled.")
              setSelected(null)
              state.reload()
            })
            .catch((caught: unknown) => {
              setActionError(caught instanceof Error ? caught.message : "Unable to cancel the meeting.")
            })
        }}
        onComplete={() => {
          if (!selected) {
            return
          }
          void completeMentorMeeting(selected.id)
            .then(() => {
              setNotice("Meeting marked completed.")
              setSelected(null)
              state.reload()
            })
            .catch((caught: unknown) => {
              setActionError(caught instanceof Error ? caught.message : "Unable to complete the meeting.")
            })
        }}
        onRetryGoogle={() => {
          if (!selected) {
            return
          }
          void syncMeetingToGoogle(selected.id).then((sync) => {
            if (!sync.synced) {
              setActionError(sync.error ?? "Google Calendar sync failed.")
              return
            }
            setNotice("Google Calendar event created.")
            setSelected(null)
            state.reload()
          })
        }}
      />
    </div>
  )
}
