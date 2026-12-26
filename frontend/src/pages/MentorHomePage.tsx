import { useMemo, useState } from "react"
import { Link } from "react-router-dom"

import { EmptyState } from "@/components/layout/EmptyState"
import { ErrorState } from "@/components/layout/ErrorState"
import { LoadingBlock } from "@/components/layout/LoadingBlock"
import { PageHeader } from "@/components/layout/PageHeader"
import { MentorStudentAvatar } from "@/components/mentors/MentorStudentAvatar"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { useAuth } from "@/hooks/auth-context"
import { useAsync } from "@/hooks/useAsync"
import {
  loadMentorOrganizationDashboard,
  mentorStudentPath,
  uniqueMentorStudentsFromGroups,
} from "@/services/mentor-organization-workspace"

export function MentorHomePage() {
  const { mentor } = useAuth()
  const [search, setSearch] = useState("")
  const state = useAsync(async () => {
    if (!mentor?.id) {
      return null
    }
    return loadMentorOrganizationDashboard(mentor.id)
  }, mentor?.id ?? "mentor-home")

  const students = useMemo(() => {
    const unique = uniqueMentorStudentsFromGroups(state.data?.organizationGroups ?? [])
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
  }, [search, state.data?.organizationGroups])

  const assignedStudentCount = uniqueMentorStudentsFromGroups(state.data?.organizationGroups ?? []).length

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Students"
        description="Students appear here when they have contribution activity in an organization assigned to you."
      />

      {state.status === "loading" ? <LoadingBlock rows={6} /> : null}
      {state.status === "error" ? (
        <ErrorState message={state.error ?? "Unable to load assigned organizations."} onRetry={state.reload} />
      ) : null}

      {state.status === "success" && (state.data?.assignedOrganizationCount ?? 0) === 0 ? (
        <EmptyState
          title="No organizations assigned"
          description="You don't have any organizations assigned yet. Contact an administrator for organization allocation."
        />
      ) : null}

      {state.status === "success" && (state.data?.assignedOrganizationCount ?? 0) > 0 ? (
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
          ) : students.length === 0 ? (
            <EmptyState
              title="No matching students"
              description="No students match that search."
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {students.map((student) => (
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
      ) : null}
    </div>
  )
}
