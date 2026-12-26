import { useState } from "react"
import { Link } from "react-router-dom"

import { MetricCards } from "@/components/dashboard/MetricCards"
import { EmptyState } from "@/components/layout/EmptyState"
import { ErrorState } from "@/components/layout/ErrorState"
import { LoadingBlock } from "@/components/layout/LoadingBlock"
import { PageHeader } from "@/components/layout/PageHeader"
import { PaginationBar } from "@/components/layout/PaginationBar"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { useAuth } from "@/hooks/auth-context"
import { useAsync } from "@/hooks/useAsync"
import { formatUtcDate } from "@/lib/dates"
import { pageCount, paginate } from "@/lib/pagination"
import {
  loadMentorOrganizationDashboard,
  mentorStudentPath,
} from "@/services/mentor-organization-workspace"
import type { PendingPrReviewItem } from "@/services/mentor-workspace"

const LIST_PAGE_SIZE = 8
const PREVIEW_COUNT = 3

function clampPage(page: number, total: number, pageSize: number): number {
  return Math.min(page, pageCount(total, pageSize))
}

function studentsAwaitingReview(pendingReviews: PendingPrReviewItem[]) {
  const byId = new Map<string, { studentId: string; studentName: string; pendingCount: number }>()

  for (const item of pendingReviews) {
    const existing = byId.get(item.studentId)
    if (existing) {
      existing.pendingCount += 1
      continue
    }
    byId.set(item.studentId, {
      studentId: item.studentId,
      studentName: item.studentName,
      pendingCount: 1,
    })
  }

  return [...byId.values()]
}

function pendingPullRequestLabel(count: number): string {
  return count === 1 ? "1 pull request" : `${count} pull requests`
}

export function MentorOverviewPage() {
  const { mentor } = useAuth()
  const [checkInPage, setCheckInPage] = useState(1)
  const [reviewExpanded, setReviewExpanded] = useState(false)
  const dashboardState = useAsync(async () => {
    if (!mentor?.id) {
      return {
        students: [],
        assignedStudentCount: 0,
        assignedOrganizationCount: 0,
        mergedPullRequestCount: 0,
        organizationGroups: [],
        openPullRequestCount: 0,
        organizationCount: 0,
        recentlyUpdatedStudents: [],
        reviewSummary: {
          openPullRequests: 0,
          reviewedPullRequests: 0,
          pendingPullRequests: 0,
          completionPercent: null,
        },
        pendingReviews: [],
        recentlyUpdatedRecords: [],
        approachingGoals: [],
        overdueGoals: [],
        studentsNeedingCheckIn: [],
      }
    }
    return loadMentorOrganizationDashboard(mentor.id)
  }, mentor?.id ?? "mentor-overview")

  const dashboard = dashboardState.status === "success" ? dashboardState.data : null
  const checkInSafePage = clampPage(checkInPage, dashboard?.studentsNeedingCheckIn.length ?? 0, LIST_PAGE_SIZE)
  const reviewStudents = studentsAwaitingReview(dashboard?.pendingReviews ?? [])
  const studentsNeedingCheckIn = paginate(
    dashboard?.studentsNeedingCheckIn ?? [],
    checkInSafePage,
    LIST_PAGE_SIZE,
  )
  const shownReviewStudents = reviewExpanded ? reviewStudents : reviewStudents.slice(0, PREVIEW_COUNT)

  return (
    <div className="space-y-6">
      {dashboardState.status === "loading" ? <LoadingBlock rows={6} /> : null}
      {dashboardState.status === "error" ? (
        <ErrorState
          message={dashboardState.error ?? "Unable to load the mentor overview."}
          onRetry={dashboardState.reload}
        />
      ) : null}

      {dashboard ? (
        <>
          <MetricCards
            className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
            items={[
              { label: "Assigned organizations", value: String(dashboard.assignedOrganizationCount) },
              { label: "Students", value: String(dashboard.assignedStudentCount) },
              { label: "Open pull requests", value: String(dashboard.reviewSummary.openPullRequests) },
              { label: "Merged PRs", value: String(dashboard.mergedPullRequestCount) },
              { label: "Reviewed PRs", value: String(dashboard.reviewSummary.reviewedPullRequests) },
              {
                label: "Review completion",
                value:
                  dashboard.reviewSummary.completionPercent === null
                    ? "—"
                    : `${dashboard.reviewSummary.completionPercent}%`,
              },
            ]}
          />

          <PageHeader title="Quick activities" />

          <Card>
            <CardHeader>
              <CardTitle>Review PRs, add goals and notes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {reviewStudents.length === 0 ? (
                <p className="text-sm text-muted-foreground">No students have pull requests waiting for review.</p>
              ) : (
                <>
                  {shownReviewStudents.map((student) => (
                    <Link
                      key={student.studentId}
                      to={mentorStudentPath(student.studentId)}
                      aria-label={student.studentName}
                      className="block rounded-lg border px-3 py-2 text-sm transition-colors hover:bg-muted/40"
                    >
                      <p className="font-medium">{student.studentName}</p>
                      <p className="text-muted-foreground">{pendingPullRequestLabel(student.pendingCount)}</p>
                    </Link>
                  ))}
                  {reviewStudents.length > PREVIEW_COUNT ? (
                    <Button type="button" variant="outline" onClick={() => setReviewExpanded((current) => !current)}>
                      {reviewExpanded ? "Show less" : "Expand"}
                    </Button>
                  ) : null}
                </>
              )}
            </CardContent>
          </Card>

          <PageHeader title="Student health" />

          <div className="grid gap-3 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Students to check in with</CardTitle>
                <CardDescription>
                  Assigned students whose latest mentoring note is older than 7 days, or who have no notes yet.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {dashboard.studentsNeedingCheckIn.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Every assigned student has a mentoring note from the last 7 days.</p>
                ) : (
                  <>
                    {studentsNeedingCheckIn.map((item) => (
                      <div key={item.studentId} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <Link
                          to="/mentor/students"
                          className="font-medium underline-offset-4 hover:underline"
                        >
                          {item.studentName}
                        </Link>
                        <span className="text-muted-foreground">
                          {item.lastNoteAt ? `Last note ${formatUtcDate(item.lastNoteAt)}` : "No notes yet"}
                        </span>
                      </div>
                    ))}
                    {dashboard.studentsNeedingCheckIn.length > LIST_PAGE_SIZE ? (
                      <PaginationBar
                        page={checkInSafePage}
                        pageSize={LIST_PAGE_SIZE}
                        total={dashboard.studentsNeedingCheckIn.length}
                        onPageChange={setCheckInPage}
                      />
                    ) : null}
                  </>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Recently updated student records</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {dashboard.recentlyUpdatedRecords.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No mentoring records have been updated yet.</p>
                ) : (
                  dashboard.recentlyUpdatedRecords.map((item) => (
                    <div key={item.studentId} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <Link
                        to="/mentor/students"
                        className="font-medium underline-offset-4 hover:underline"
                      >
                        {item.studentName}
                      </Link>
                      <span className="text-muted-foreground">{formatUtcDate(item.updatedAt)}</span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          {dashboard.assignedOrganizationCount === 0 ? (
            <EmptyState
              title="No organizations assigned"
              description="You don't have any organizations assigned yet. Contact an administrator for organization allocation."
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              Open{" "}
              <Link to="/mentor/students" className="underline-offset-4 hover:underline">
                My Students
              </Link>{" "}
              to browse students grouped by assigned organization.
            </p>
          )}
        </>
      ) : null}
    </div>
  )
}
