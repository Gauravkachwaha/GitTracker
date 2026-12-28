import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { durationMinutes, formatZonedDateTime } from "@/lib/meeting-calendar"
import type { MentorMeetingView } from "@/types/meetings"

export function UpcomingMeetings({
  meetings,
  emptyLabel = "No upcoming meetings.",
}: {
  meetings: MentorMeetingView[]
  emptyLabel?: string
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Upcoming Meetings</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {meetings.length === 0 ? (
          <p className="text-sm text-muted-foreground">{emptyLabel}</p>
        ) : (
          meetings.map((meeting) => (
            <div key={meeting.id} className="rounded-lg border px-3 py-2 text-sm">
              <p className="font-medium">{meeting.title}</p>
              <p className="text-muted-foreground">
                {meeting.studentName} · {meeting.organizationName}
              </p>
              <p className="text-muted-foreground">
                {formatZonedDateTime(meeting.start_at, meeting.timezone)} · {durationMinutes(meeting.start_at, meeting.end_at)} min
              </p>
              {meeting.meeting_url ? (
                <a href={meeting.meeting_url} className="underline-offset-4 hover:underline" target="_blank" rel="noreferrer">
                  Join meeting
                </a>
              ) : null}
            </div>
          ))
        )}
      </CardContent>
    </Card>
  )
}
