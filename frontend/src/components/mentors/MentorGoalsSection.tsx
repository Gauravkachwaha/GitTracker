import { useMemo, useState } from "react"

import { FilterSelect } from "@/components/filters/FilterSelect"
import { EmptyState } from "@/components/layout/EmptyState"
import { ConfirmDialog } from "@/components/mentors/ConfirmDialog"
import { MentorGoalFormDialog, type MentorGoalFormValues } from "@/components/mentors/MentorGoalFormDialog"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { formatUtcDate, formatUtcDateTime } from "@/lib/dates"
import {
  GOAL_STATUS_OPTIONS,
  filterGoalsByStatus,
  goalPriorityLabel,
  goalStatusLabel,
  isGoalOverdue,
  type GoalStatusFilter,
} from "@/lib/mentor-mentoring"
import {
  createMentorStudentGoal,
  deleteMentorStudentGoal,
  updateMentorStudentGoal,
} from "@/services/mentor-mentoring"
import type { MentorGoalStatus, MentorStudentGoal } from "@/types/database"

const STATUS_FILTERS: Array<{ value: GoalStatusFilter; label: string }> = [
  { value: "all", label: "All goals" },
  ...GOAL_STATUS_OPTIONS,
]
const BOARD_PREVIEW_COUNT = 3

function statusBadgeVariant(status: MentorGoalStatus): "default" | "secondary" | "outline" {
  if (status === "completed") {
    return "default"
  }
  if (status === "cancelled") {
    return "outline"
  }
  return "secondary"
}

export function MentorGoalsSection({
  goals,
  mentorId,
  studentId,
  organizationId,
  canEdit = false,
  onChanged,
  sectionId = "goals",
  authorNames,
  emptyDescription,
}: {
  goals: MentorStudentGoal[]
  mentorId?: string
  studentId: string
  organizationId?: string | null
  canEdit?: boolean
  onChanged?: () => void
  sectionId?: string
  authorNames?: Record<string, string>
  emptyDescription?: string
}) {
  const [filter, setFilter] = useState<GoalStatusFilter>("all")
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<MentorStudentGoal | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<MentorStudentGoal | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)

  const visible = useMemo(() => filterGoalsByStatus(goals, filter), [filter, goals])
  const shown = expanded ? visible : visible.slice(0, BOARD_PREVIEW_COUNT)

  async function handleSave(values: MentorGoalFormValues) {
    setSaving(true)
    setFormError(null)
    try {
      if (editing) {
        await updateMentorStudentGoal(editing.id, values)
        setNotice("Goal updated.")
      } else {
        if (!mentorId) {
          throw new Error("Goals require a mentor.")
        }
        if (organizationId === undefined) {
          throw new Error("Goals require an organization.")
        }
        await createMentorStudentGoal({
          mentorId,
          studentId,
          organizationId,
          ...values,
        })
        setNotice("Goal added.")
      }
      setFormOpen(false)
      setEditing(null)
      onChanged?.()
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : "Unable to save the goal.")
    } finally {
      setSaving(false)
    }
  }

  async function handleStatusChange(goal: MentorStudentGoal, status: MentorGoalStatus) {
    setActionError(null)
    try {
      await updateMentorStudentGoal(goal.id, {
        title: goal.title,
        description: goal.description ?? "",
        status,
        priority: goal.priority,
        dueDate: goal.due_date ?? "",
      })
      setNotice(status === "completed" ? "Goal marked completed." : "Goal status updated.")
      onChanged?.()
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : "Unable to update the goal.")
    }
  }

  async function handleDelete() {
    if (!deleteTarget) {
      return
    }
    setDeleting(true)
    setActionError(null)
    try {
      await deleteMentorStudentGoal(deleteTarget.id)
      setNotice("Goal deleted.")
      setDeleteTarget(null)
      onChanged?.()
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : "Unable to delete the goal.")
    } finally {
      setDeleting(false)
    }
  }

  return (
    <section id={sectionId} className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <h3 className="text-lg font-semibold">Goals</h3>
        <div className="flex flex-wrap items-end gap-3">
          <FilterSelect
            label="Status"
            value={filter}
            options={STATUS_FILTERS}
            onChange={(value) => {
              setFilter(value as GoalStatusFilter)
              setExpanded(false)
            }}
          />
          {canEdit ? (
            <Button
              type="button"
              onClick={() => {
                setEditing(null)
                setFormError(null)
                setFormOpen(true)
              }}
            >
              Add goal
            </Button>
          ) : null}
        </div>
      </div>
      {notice ? (
        <Alert>
          <AlertTitle>Saved</AlertTitle>
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}
      {actionError ? (
        <Alert variant="destructive">
          <AlertTitle>Unable to update goals</AlertTitle>
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      ) : null}
      {visible.length === 0 ? (
        <EmptyState
          title="No goals yet"
          description={
            goals.length === 0
              ? (emptyDescription ?? "Add a goal to track the next step for this student.")
              : "No goals match the current status filter."
          }
        />
      ) : (
        <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((goal) => {
            const overdue = isGoalOverdue(goal)
            return (
              <Card
                key={goal.id}
                className={`flex min-h-56 flex-col sm:aspect-square ${
                  goal.status === "completed" ? "bg-emerald-500/10" : overdue ? "bg-destructive/5" : ""
                }`}
              >
                <CardHeader className="gap-2">
                  <CardTitle className="line-clamp-2">{goal.title}</CardTitle>
                  <div className="flex flex-wrap gap-2">
                    <Badge variant={statusBadgeVariant(goal.status)}>{goalStatusLabel(goal.status)}</Badge>
                    <Badge variant={goal.priority === "high" ? "destructive" : "outline"}>
                      {goalPriorityLabel(goal.priority)}
                    </Badge>
                    {overdue ? <Badge variant="destructive">Overdue</Badge> : null}
                  </div>
                </CardHeader>
                <CardContent className="min-h-0 flex-1 overflow-y-auto">
                  {goal.description ? (
                    <p className="text-sm text-muted-foreground">{goal.description}</p>
                  ) : (
                    <p className="text-sm text-muted-foreground">No description.</p>
                  )}
                  <p className="mt-3 text-xs text-muted-foreground">
                    Due {formatUtcDate(goal.due_date)}
                    {goal.completed_at ? ` · Completed ${formatUtcDateTime(goal.completed_at)}` : ""}
                  </p>
                  {authorNames ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Given by: {authorNames[goal.mentor_id] || "Unknown mentor"}
                    </p>
                  ) : null}
                </CardContent>
                {canEdit ? (
                  <CardFooter className="mt-auto flex flex-wrap gap-2 bg-transparent">
                    {goal.status !== "completed" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void handleStatusChange(goal, "completed")}
                      >
                        Mark completed
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void handleStatusChange(goal, "in_progress")}
                      >
                        Reopen
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditing(goal)
                        setFormError(null)
                        setFormOpen(true)
                      }}
                    >
                      Edit
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => setDeleteTarget(goal)}>
                      Delete
                    </Button>
                  </CardFooter>
                ) : null}
              </Card>
            )
          })}
        </div>
        {visible.length > BOARD_PREVIEW_COUNT ? (
          <Button type="button" variant="outline" onClick={() => setExpanded((current) => !current)}>
            {expanded ? "Show less" : "Expand"}
          </Button>
        ) : null}
        </div>
      )}
      <MentorGoalFormDialog
        open={formOpen}
        goal={editing}
        submitting={saving}
        error={formError}
        onOpenChange={(open) => {
          setFormOpen(open)
          if (!open) {
            setEditing(null)
          }
        }}
        onSubmit={handleSave}
      />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete goal"
        description="This goal will be removed from the student record."
        confirmLabel="Delete goal"
        submitting={deleting}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null)
          }
        }}
        onConfirm={handleDelete}
      />
    </section>
  )
}
