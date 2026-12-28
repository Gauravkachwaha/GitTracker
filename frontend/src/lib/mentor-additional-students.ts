import { mentorStudentDisplayName } from "@/services/mentors"
import type { StudentWithRelations } from "@/types/database"

export type MentorStudentCategoryCounts = {
  organizationStudents: number
  additionalStudents: number
  totalUniqueStudents: number
  overlapStudents: number
}

export function mentorStudentCategoryCounts(
  organizationStudentIds: string[],
  additionalStudentIds: string[],
): MentorStudentCategoryCounts {
  const organization = new Set(organizationStudentIds)
  const additional = new Set(additionalStudentIds)
  const total = new Set([...organization, ...additional])
  let overlapStudents = 0
  for (const studentId of additional) {
    if (organization.has(studentId)) {
      overlapStudents += 1
    }
  }
  return {
    organizationStudents: organization.size,
    additionalStudents: additional.size,
    totalUniqueStudents: total.size,
    overlapStudents,
  }
}

export function additionalStudentsOutsideOrganizations<T extends { student_id: string }>(
  additionalStudents: T[],
  organizationStudentIds: Iterable<string>,
): T[] {
  const organization = new Set(organizationStudentIds)
  return additionalStudents.filter((student) => !organization.has(student.student_id))
}

export function additionalStudentSearchMatch(
  student: { studentName: string; githubUsername: string; cohortName?: string | null },
  query: string,
): boolean {
  const needle = query.trim().toLowerCase()
  if (!needle) {
    return true
  }
  return (
    student.studentName.toLowerCase().includes(needle) ||
    student.githubUsername.toLowerCase().includes(needle) ||
    (student.cohortName ?? "").toLowerCase().includes(needle)
  )
}

export type AddStudentCandidate = {
  studentId: string
  studentName: string
  githubUsername: string
  cohortName: string | null
  openPullRequests: number
  mergedPullRequests: number
  alreadyOrganizationStudent: boolean
  alreadyAdditionalStudent: boolean
}

export function candidatesFromStudents(
  students: StudentWithRelations[],
  organizationStudentIds: Set<string>,
  additionalStudentIds: Set<string>,
  pullRequestCounts: Map<string, { open: number; merged: number }>,
): AddStudentCandidate[] {
  return students
    .filter((student) => student.is_active)
    .map((student) => {
      const counts = pullRequestCounts.get(student.id) ?? { open: 0, merged: 0 }
      return {
        studentId: student.id,
        studentName: mentorStudentDisplayName(student),
        githubUsername: student.github_username,
        cohortName: student.cohorts?.name ?? null,
        openPullRequests: counts.open,
        mergedPullRequests: counts.merged,
        alreadyOrganizationStudent: organizationStudentIds.has(student.id),
        alreadyAdditionalStudent: additionalStudentIds.has(student.id),
      }
    })
    .sort((left, right) => left.studentName.localeCompare(right.studentName))
}
