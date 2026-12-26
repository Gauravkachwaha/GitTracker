import { useEffect, useMemo, useRef, useState } from "react"
import { cn } from "cn"
import { CheckIcon } from "lucide-react"

import { FilterSelect } from "@/components/filters/FilterSelect"
import { EmptyState } from "@/components/layout/EmptyState"
import { GithubLink } from "@/components/layout/GithubLink"
import { PaginationBar } from "@/components/layout/PaginationBar"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  filterPullRequests,
  filterPullRequestsByReviewStatus,
  isPullRequestReviewed,
  sortPullRequestsByReviewPlacement,
  type PullRequestFilter,
  type ReviewStatusFilter,
} from "@/lib/mentor-workspace"
import { classifyPullRequest } from "@/lib/metrics"
import { paginate } from "@/lib/pagination"
import { listMentorPrReviewEvents, setMentorPrReviewStatus } from "@/services/mentor-pr-reviews"
import type { MentorReviewedPullRequest } from "@/services/mentor-workspace"

const PAGE_SIZE = 10
const REVIEW_MOVE_DELAY_MS = 320

const STATE_FILTERS: Array<{ value: PullRequestFilter; label: string }> = [
  { value: "all", label: "All PRs" },
  { value: "open", label: "Open" },
  { value: "merged", label: "Merged" },
  { value: "closed", label: "Closed" },
]

const REVIEW_FILTERS: Array<{ value: ReviewStatusFilter; label: string }> = [
  { value: "all", label: "All reviews" },
  { value: "awaiting", label: "Awaiting review" },
  { value: "reviewed", label: "Reviewed" },
]

export function MentorPullRequestList({
  pullRequests,
  canReview = false,
  organizationId,
  reviewedFirst = false,
  sectionId = "pull-requests",
}: {
  pullRequests: MentorReviewedPullRequest[]
  canReview?: boolean
  organizationId?: string | null
  reviewedFirst?: boolean
  sectionId?: string
}) {
  const [rows, setRows] = useState(pullRequests)
  const [sourceRows, setSourceRows] = useState(pullRequests)
  const [stateFilter, setStateFilter] = useState<PullRequestFilter>("all")
  const [reviewFilter, setReviewFilter] = useState<ReviewStatusFilter>("all")
  const [page, setPage] = useState(1)
  const [savingIds, setSavingIds] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [heldReviewed, setHeldReviewed] = useState<Record<string, boolean>>({})
  const holdTimers = useRef<Record<string, number>>({})

  if (sourceRows !== pullRequests) {
    setSourceRows(pullRequests)
    setRows(pullRequests)
  }

  useEffect(() => {
    const timers = holdTimers.current
    return () => {
      for (const timer of Object.values(timers)) {
        window.clearTimeout(timer)
      }
    }
  }, [])

  const filtered = useMemo(() => {
    const byState = filterPullRequests(rows, stateFilter)
    return sortPullRequestsByReviewPlacement(
      filterPullRequestsByReviewStatus(byState, reviewFilter),
      reviewedFirst,
      heldReviewed,
    )
  }, [heldReviewed, reviewFilter, reviewedFirst, rows, stateFilter])
  const paged = paginate(filtered, page, PAGE_SIZE)

  function holdReviewPlacement(pullRequestId: string, reviewed: boolean) {
    setHeldReviewed((current) => ({ ...current, [pullRequestId]: reviewed }))
    const existing = holdTimers.current[pullRequestId]
    if (existing) {
      window.clearTimeout(existing)
    }
    holdTimers.current[pullRequestId] = window.setTimeout(() => {
      setHeldReviewed((current) => {
        const next = { ...current }
        delete next[pullRequestId]
        return next
      })
      delete holdTimers.current[pullRequestId]
    }, REVIEW_MOVE_DELAY_MS)
  }

  async function saveReview(pullRequest: MentorReviewedPullRequest, reviewed: boolean) {
    if (savingIds.includes(pullRequest.id)) {
      return
    }
    const previousReviewed = isPullRequestReviewed(pullRequest.mentorReview)
    setSavingIds((current) => [...current, pullRequest.id])
    setError(null)
    holdReviewPlacement(pullRequest.id, previousReviewed)
    setRows((current) =>
      current.map((row) =>
        row.id === pullRequest.id
          ? {
              ...row,
              mentorReview: {
                id: row.mentorReview?.id ?? `pending-${row.id}`,
                mentor_id: row.mentorReview?.mentor_id ?? "",
                student_id: row.mentorReview?.student_id ?? row.student_id ?? "",
                pull_request_id: row.id,
                organization_id: organizationId ?? row.mentorReview?.organization_id ?? null,
                status: reviewed,
                reviewed_at: reviewed ? new Date().toISOString() : null,
                reviewed_by: row.mentorReview?.reviewed_by ?? null,
                created_at: row.mentorReview?.created_at ?? new Date().toISOString(),
                updated_at: new Date().toISOString(),
              },
            }
          : row,
      ),
    )
    try {
      if (!organizationId) {
        throw new Error("Review status requires an organization.")
      }
      const saved = await setMentorPrReviewStatus(pullRequest.id, reviewed, organizationId)
      const events = await listMentorPrReviewEvents([saved.id])
      setRows((current) =>
        current.map((row) =>
          row.id === pullRequest.id ? { ...row, mentorReview: saved, reviewEvents: events } : row,
        ),
      )
    } catch (caught) {
      setRows((current) =>
        current.map((row) => (row.id === pullRequest.id ? pullRequest : row)),
      )
      setHeldReviewed((current) => {
        const next = { ...current }
        delete next[pullRequest.id]
        return next
      })
      setError(caught instanceof Error ? caught.message : "Unable to save the review status.")
    } finally {
      setSavingIds((current) => current.filter((id) => id !== pullRequest.id))
    }
  }

  return (
    <section id={sectionId} className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h3 className="text-lg font-semibold">Pull requests</h3>
          {canReview ? (
            <p className="text-sm text-muted-foreground">Tick a pull request after you review it.</p>
          ) : reviewedFirst ? (
            <p className="text-sm text-muted-foreground">
              Green pull requests have been reviewed by the mentor.
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">Reviewed pull requests are listed last.</p>
          )}
        </div>
        <div className="flex flex-wrap gap-3">
          <FilterSelect
            label="State"
            value={stateFilter}
            options={STATE_FILTERS}
            onChange={(value) => {
              setStateFilter(value as PullRequestFilter)
              setPage(1)
            }}
          />
          <FilterSelect
            label="Review"
            value={reviewFilter}
            options={REVIEW_FILTERS}
            onChange={(value) => {
              setReviewFilter(value as ReviewStatusFilter)
              setPage(1)
            }}
          />
        </div>
      </div>
      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Unable to save review</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      {filtered.length === 0 ? (
        <EmptyState
          title="No pull requests"
          description={
            rows.length === 0
              ? "This student has no stored pull requests."
              : "No pull requests match the current filters."
          }
        />
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12">
                  <span className="sr-only">Reviewed</span>
                </TableHead>
                <TableHead>Number</TableHead>
                <TableHead>Title</TableHead>
                <TableHead>Repository</TableHead>
                <TableHead>State</TableHead>
                <TableHead>GitHub</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paged.map((row) => {
                const reviewed = isPullRequestReviewed(row.mentorReview)
                const saving = savingIds.includes(row.id)
                return (
                  <TableRow
                    key={row.id}
                    id={`pr-${row.id}`}
                    className={cn(
                      "transition-colors duration-300",
                      reviewed && "bg-emerald-500/10 hover:bg-emerald-500/15",
                    )}
                  >
                    <TableCell
                      className={cn(
                        "w-12 transition-colors duration-300",
                        reviewed && "bg-emerald-500/15",
                      )}
                    >
                      <ReviewTick
                        pullRequest={row}
                        reviewed={reviewed}
                        canReview={canReview}
                        saving={saving}
                        onToggle={() => {
                          void saveReview(row, !reviewed)
                        }}
                      />
                    </TableCell>
                    <TableCell className="tabular-nums">#{row.number}</TableCell>
                    <TableCell className="max-w-xs truncate">
                      <GithubLink href={row.html_url}>{row.title}</GithubLink>
                    </TableCell>
                    <TableCell>
                      <GithubLink href={row.repositories?.html_url}>
                        {row.repositories?.full_name ?? "—"}
                      </GithubLink>
                    </TableCell>
                    <TableCell className="capitalize">{classifyPullRequest(row)}</TableCell>
                    <TableCell>
                      <GithubLink href={row.html_url}>Open</GithubLink>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
          <PaginationBar page={page} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage} />
        </>
      )}
    </section>
  )
}

function ReviewTick({
  pullRequest,
  reviewed,
  canReview,
  saving,
  onToggle,
}: {
  pullRequest: MentorReviewedPullRequest
  reviewed: boolean
  canReview: boolean
  saving: boolean
  onToggle: () => void
}) {
  const label = canReview
    ? reviewed
      ? `Mark #${pullRequest.number} as pending`
      : `Mark #${pullRequest.number} as reviewed`
    : reviewed
      ? `Reviewed #${pullRequest.number}`
      : `Not reviewed #${pullRequest.number}`

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={reviewed}
      disabled={!canReview || saving}
      onClick={onToggle}
      className={cn(
        "flex size-8 items-center justify-center rounded-md border transition-all duration-200",
        reviewed
          ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-600 shadow-sm"
          : "border-border bg-background text-emerald-500/0 hover:border-emerald-400/70 hover:bg-emerald-500/5 hover:text-emerald-500/50",
        canReview ? "cursor-pointer" : "cursor-default opacity-90",
        saving && "opacity-60",
      )}
    >
      <CheckIcon className={cn("size-4 transition-opacity duration-200", reviewed ? "opacity-100" : "opacity-0")} />
    </button>
  )
}
