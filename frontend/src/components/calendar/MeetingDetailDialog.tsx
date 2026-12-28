import { Link } from "react-router-dom"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  durationMinutes,
  formatZonedDate,
  formatZonedDateTime,
  formatZonedTime,
  meetingDisplayStatus,
  studentCalendarColor,
} from "@/lib/meeting-calendar"
import type { MentorMeetingView } from "@/types/meetings"

function DetailItem({ label, value }: { label: string; value: string }) {
  return (
    <p>
      <span className="text-muted-foreground">{label}:</span> {value}
    </p>
  )
}

export function MeetingDetailDialog({
  meeting,
  readOnly = false,
  studentPath,
  onOpenChange,
  onEdit,
  onCancel,
  onComplete,
  onRetryGoogle,
}: {
  meeting: MentorMeetingView | null
  readOnly?: boolean
  studentPath: string | null
  onOpenChange: (open: boolean) => void
  onEdit?: () => void
  onCancel?: () => void
  onComplete?: () => void
  onRetryGoogle?: () => void
}) {
  const status = meeting ? meetingDisplayStatus(meeting) : null
  const canComplete = Boolean(meeting && meeting.status === "scheduled" && status === "Past")
  const canEdit = Boolean(!readOnly && meeting && meeting.status !== "cancelled")
  const canRetryGoogle = Boolean(!readOnly && meeting?.google_calendar_sync_status === "failed")
  const showFooter = canEdit || canRetryGoogle
  const color = meeting ? studentCalendarColor(meeting.student_id) : null
  const duration = meeting ? durationMinutes(meeting.start_at, meeting.end_at) : 0

  return (
    <Dialog open={Boolean(meeting)} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-md">
        {meeting && color ? (
          <>
            <div
              className="border-b px-4 py-4 pr-12"
              style={{ background: color.background, borderColor: color.border }}
            >
              <DialogHeader className="gap-2">
                <div className="flex items-start justify-between gap-3">
                  <DialogTitle className="text-lg leading-snug">{meeting.title}</DialogTitle>
                  <Badge variant="outline" className="bg-background/70">
                    {status}
                  </Badge>
                </div>
                <DialogDescription>
                  {meeting.studentName}
                  {meeting.githubUsername ? ` · @${meeting.githubUsername}` : ""}
                </DialogDescription>
              </DialogHeader>
            </div>

            <div className="space-y-4 px-4 py-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <DetailItem label="Date" value={formatZonedDate(meeting.start_at, meeting.timezone)} />
                <DetailItem
                  label="Time"
                  value={`${formatZonedTime(meeting.start_at, meeting.timezone)} – ${formatZonedTime(meeting.end_at, meeting.timezone)}`}
                />
                <DetailItem label="Duration" value={`${duration} min`} />
                <DetailItem label="Timezone" value={meeting.timezone} />
                <div className="sm:col-span-2">
                  <DetailItem label="Organization" value={meeting.organizationName} />
                </div>
              </div>

              <div>
                <p className="text-muted-foreground">Agenda</p>
                <p className="whitespace-pre-wrap">{meeting.description?.trim() ? meeting.description : "No agenda"}</p>
              </div>

              <div>
                <p className="text-muted-foreground">Meeting link</p>
                {meeting.meeting_url ? (
                  <Button asChild className="mt-2">
                    <a href={meeting.meeting_url} target="_blank" rel="noreferrer">
                      Join meeting
                    </a>
                  </Button>
                ) : (
                  <p>No meeting link</p>
                )}
              </div>

              {meeting.status === "cancelled" && meeting.cancelled_at ? (
                <DetailItem
                  label="Cancelled"
                  value={formatZonedDateTime(meeting.cancelled_at, meeting.timezone)}
                />
              ) : null}

              {canRetryGoogle ? (
                <p className="text-sm text-muted-foreground">Google Calendar sync failed.</p>
              ) : null}

              {studentPath ? (
                <Button variant="outline" asChild>
                  <Link to={studentPath}>Open student</Link>
                </Button>
              ) : null}
            </div>

            {showFooter ? (
              <DialogFooter className="mx-0 mb-0">
                {canEdit ? (
                  <>
                    <Button type="button" variant="outline" onClick={onEdit}>
                      Edit
                    </Button>
                    {canComplete ? (
                      <Button type="button" variant="outline" onClick={onComplete}>
                        Mark completed
                      </Button>
                    ) : null}
                    <Button type="button" variant="outline" onClick={onCancel}>
                      Cancel meeting
                    </Button>
                  </>
                ) : null}
                {canRetryGoogle ? (
                  <Button type="button" onClick={onRetryGoogle}>
                    Retry Google Calendar
                  </Button>
                ) : null}
              </DialogFooter>
            ) : null}
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
