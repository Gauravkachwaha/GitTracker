import { useMemo, useState } from "react"
import { Link } from "react-router-dom"

import { EmptyState } from "@/components/layout/EmptyState"
import { ConfirmDialog } from "@/components/mentors/ConfirmDialog"
import { MentorStudentAvatar } from "@/components/mentors/MentorStudentAvatar"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { additionalStudentSearchMatch } from "@/lib/mentor-additional-students"
import type { MentorAdditionalStudentRow } from "@/services/mentor-additional-students"

export function AdditionalStudentsSection({
  students,
  studentPath,
  canManage = false,
  description = "Students you mentor independently, outside your assigned organizations.",
  emptyDescription = "Add a student to track mentoring outside your assigned organizations.",
  onAdd,
  onRemove,
}: {
  students: MentorAdditionalStudentRow[]
  studentPath: (studentId: string) => string
  canManage?: boolean
  description?: string
  emptyDescription?: string
  onAdd?: () => void
  onRemove?: (student: MentorAdditionalStudentRow) => Promise<void>
}) {
  const [search, setSearch] = useState("")
  const [removeTarget, setRemoveTarget] = useState<MentorAdditionalStudentRow | null>(null)
  const [removing, setRemoving] = useState(false)

  const visible = useMemo(() => {
    return students
      .filter((student) => additionalStudentSearchMatch(student, search))
      .sort((left, right) => left.studentName.localeCompare(right.studentName))
  }, [search, students])

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold">Additional Students</h2>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        {canManage ? (
          <Button type="button" onClick={onAdd}>
            Add Students
          </Button>
        ) : null}
      </div>

      {students.length === 0 ? (
        <EmptyState
          title="No additional students"
          description={emptyDescription}
        />
      ) : (
        <div className="space-y-6">
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search additional students"
            aria-label="Search additional students"
          />
          {visible.length === 0 ? (
            <EmptyState title="No matching students" description="No additional students match that search." />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {visible.map((student) => (
                <div key={student.student_id} className="space-y-2">
                  <Link
                    to={studentPath(student.student_id)}
                    className="block rounded-xl outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Card className="h-full transition-colors hover:bg-muted/40">
                      <CardHeader className="flex flex-row items-start gap-3">
                        <MentorStudentAvatar name={student.studentName} avatarUrl={student.avatarUrl} />
                        <div className="min-w-0">
                          <CardTitle>{student.studentName}</CardTitle>
                          <CardDescription>@{student.githubUsername}</CardDescription>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-1 text-sm text-muted-foreground">
                        <p>
                          {student.openPullRequests} open PR{student.openPullRequests === 1 ? "" : "s"}
                          {` · ${student.mergedPullRequests} merged PR${student.mergedPullRequests === 1 ? "" : "s"}`}
                        </p>
                      </CardContent>
                    </Card>
                  </Link>
                  {canManage ? (
                    <Button type="button" variant="outline" size="sm" onClick={() => setRemoveTarget(student)}>
                      Remove from My Students
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(removeTarget)}
        title="Remove from My Students"
        description="This student will disappear from Additional Students. GitHub contribution data stays unchanged. Existing notes, goals, meetings, and mentoring history are preserved. The student is not removed from any organization. If they independently qualify as an organization student, they remain visible there."
        confirmLabel="Remove from My Students"
        submitting={removing}
        onOpenChange={(open) => {
          if (!open) {
            setRemoveTarget(null)
          }
        }}
        onConfirm={async () => {
          if (!removeTarget || !onRemove) {
            return
          }
          setRemoving(true)
          try {
            await onRemove(removeTarget)
            setRemoveTarget(null)
          } finally {
            setRemoving(false)
          }
        }}
      />
    </section>
  )
}
