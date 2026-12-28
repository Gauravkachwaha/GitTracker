import { useMemo, useState } from "react"
import { Link } from "react-router-dom"

import { EmptyState } from "@/components/layout/EmptyState"
import { ErrorState } from "@/components/layout/ErrorState"
import { LoadingBlock } from "@/components/layout/LoadingBlock"
import { PageHeader } from "@/components/layout/PageHeader"
import { AddAdditionalStudentsDialog } from "@/components/mentors/AddAdditionalStudentsDialog"
import { AdditionalStudentsSection } from "@/components/mentors/AdditionalStudentsSection"
import { MentorStudentAvatar } from "@/components/mentors/MentorStudentAvatar"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { useAuth } from "@/hooks/auth-context"
import { useAsync } from "@/hooks/useAsync"
import { candidatesFromStudents } from "@/lib/mentor-additional-students"
import { lifetimeRange } from "@/lib/mentor-workspace"
import { listAllPullRequests } from "@/services/contributions"
import {
  addMentorAdditionalStudents,
  loadMentorAdditionalStudentRows,
  removeMentorAdditionalStudent,
} from "@/services/mentor-additional-students"
import {
  loadMentorOrganizationDashboard,
  mentorStudentPath,
  uniqueMentorStudentsFromGroups,
} from "@/services/mentor-organization-workspace"
import { listStudents } from "@/services/students"

export function MentorHomePage() {
  const { mentor } = useAuth()
  const [search, setSearch] = useState("")
  const [addOpen, setAddOpen] = useState(false)
  const [addSaving, setAddSaving] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)
  const state = useAsync(async () => {
    if (!mentor?.id) {
      return null
    }
    const [dashboard, additionalStudents, students, pullRequests] = await Promise.all([
      loadMentorOrganizationDashboard(mentor.id),
      loadMentorAdditionalStudentRows(mentor.id),
      listStudents(),
      listAllPullRequests({ range: lifetimeRange() }),
    ])
    return { dashboard, additionalStudents, students, pullRequests }
  }, mentor?.id ?? "mentor-home")

  const organizationStudents = useMemo(() => {
    const unique = uniqueMentorStudentsFromGroups(state.data?.dashboard.organizationGroups ?? [])
    const query = search.trim().toLowerCase()
    if (!query) {
      return unique
    }
    return unique.filter((student) => {
      return (
        student.studentName.toLowerCase().includes(query) ||
        student.githubUsername.toLowerCase().includes(query) ||
        student.organizationNames.some((name) => name.toLowerCase().includes(query))
      )
    })
  }, [search, state.data?.dashboard.organizationGroups])

  const assignedStudentCount = uniqueMentorStudentsFromGroups(
    state.data?.dashboard.organizationGroups ?? [],
  ).length
  const pullRequestCounts = useMemo(() => {
    const countsByStudent = new Map<string, { open: number; merged: number }>()
    for (const pullRequest of state.data?.pullRequests ?? []) {
      if (!pullRequest.student_id) {
        continue
      }
      const current = countsByStudent.get(pullRequest.student_id) ?? { open: 0, merged: 0 }
      if (pullRequest.is_merged) {
        current.merged += 1
      } else if (pullRequest.state === "open") {
        current.open += 1
      }
      countsByStudent.set(pullRequest.student_id, current)
    }
    return countsByStudent
  }, [state.data?.pullRequests])

  return (
    <div className="space-y-8">
      <PageHeader title="My Students" />

      {state.status === "loading" ? <LoadingBlock rows={6} /> : null}
      {state.status === "error" ? (
        <ErrorState message={state.error ?? "Unable to load assigned organizations."} onRetry={state.reload} />
      ) : null}

      {state.status === "success" && state.data ? (
        <>
          <section className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Students appear here when they have contribution activity in an organization assigned to you.
            </p>

            {state.data.dashboard.assignedOrganizationCount === 0 ? (
              <EmptyState
                title="No organizations assigned"
                description="You don't have any organizations assigned yet. Contact an administrator for organization allocation."
              />
            ) : (
              <div className="space-y-6">
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search students or organizations"
                  aria-label="Search students or organizations"
                />
                {assignedStudentCount === 0 ? (
                  <EmptyState
                    title="No students yet"
                    description="Students appear here when they have contribution activity in an organization assigned to you."
                  />
                ) : organizationStudents.length === 0 ? (
                  <EmptyState title="No matching students" description="No students match that search." />
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {organizationStudents.map((student) => (
                      <Link
                        key={student.studentId}
                        to={mentorStudentPath(student.studentId)}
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
                            <p>{student.organizationNames.join(", ")}</p>
                            <p>
                              {student.openPullRequests} open PR{student.openPullRequests === 1 ? "" : "s"}
                              {` · ${student.mergedPullRequests} merged PR${student.mergedPullRequests === 1 ? "" : "s"}`}
                            </p>
                          </CardContent>
                        </Card>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          <AdditionalStudentsSection
            students={state.data.additionalStudents}
            studentPath={mentorStudentPath}
            canManage
            onAdd={() => {
              setAddError(null)
              setAddOpen(true)
            }}
            onRemove={async (student) => {
              await removeMentorAdditionalStudent(student.student_id)
              state.reload()
            }}
          />

          <AddAdditionalStudentsDialog
            open={addOpen}
            candidates={candidatesFromStudents(
              state.data.students,
              new Set(
                uniqueMentorStudentsFromGroups(state.data.dashboard.organizationGroups).map(
                  (student) => student.studentId,
                ),
              ),
              new Set(state.data.additionalStudents.map((student) => student.student_id)),
              pullRequestCounts,
            )}
            saving={addSaving}
            error={addError}
            onOpenChange={setAddOpen}
            onConfirm={async (studentIds) => {
              setAddSaving(true)
              setAddError(null)
              try {
                await addMentorAdditionalStudents(studentIds)
                setAddOpen(false)
                state.reload()
              } catch (caught) {
                setAddError(caught instanceof Error ? caught.message : "Unable to add students.")
              } finally {
                setAddSaving(false)
              }
            }}
          />
        </>
      ) : null}
    </div>
  )
}
