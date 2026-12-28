import { fetchAllRows } from "@/lib/query"
import {
  lastGithubActivityAt,
  lifetimeRange,
  recentMentorActivity,
  reviewedPullRequestCount,
  sortPullRequestsForReview,
} from "@/lib/mentor-workspace"
import { mentoringSummary } from "@/lib/mentor-mentoring"
import { requireSupabase } from "@/lib/supabase"
import { ADDITIONAL_STUDENT_SCOPE } from "@/lib/admin-mentor-student-activity"
import { additionalStudentsOutsideOrganizations } from "@/lib/mentor-additional-students"
import { listAllCommits, listAllIssues, listAllPullRequests } from "@/services/contributions"
import { listGsocOrganizations } from "@/services/gsoc-organizations"
import { listMentorStudentGoals, listMentorStudentNotes } from "@/services/mentor-mentoring"
import { listMentorPrReviewEvents, listMentorPrReviews } from "@/services/mentor-pr-reviews"
import { mentorStudentDisplayName } from "@/services/mentors"
import {
  listMentorOrganizationStudents,
  listStudentOrganizationActivity,
  listStudentsByIds,
} from "@/services/organizations"
import { listMentorMeetings } from "@/services/mentor-meetings"
import { listStudents } from "@/services/students"
import type { AdminMentorStudentWorkspace } from "@/lib/admin-mentor-student-activity"
import type { MentorAdditionalStudent, MentorPrReview, MentorPrReviewEvent, PullRequest, Student } from "@/types/database"
import type { MentorReviewedPullRequest } from "@/services/mentor-workspace"
import type { CalendarStudentOption, MentorMeetingView } from "@/types/meetings"

const ADDITIONAL_SELECT =
  "id, mentor_id, student_id, added_at, added_by, is_active, removed_at, removed_by, created_at, updated_at"

export type MentorAdditionalStudentRow = MentorAdditionalStudent & {
  studentName: string
  githubUsername: string
  avatarUrl: string | null
  cohortName: string | null
  openPullRequests: number
  mergedPullRequests: number
  lastActivityAt: string | null
  lastMentoringUpdate: string | null
  nextMeetingAt: string | null
  alsoOrganizationStudent: boolean
}

export async function reconcileMentorAdditionalStudents(mentorId: string): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.rpc("reconcile_mentor_additional_students", {
    p_mentor_id: mentorId,
  })
  if (error) {
    throw new Error(error.message)
  }
}

export async function listMentorAdditionalStudents(
  mentorId: string,
  options?: { includeInactive?: boolean },
): Promise<MentorAdditionalStudent[]> {
  await reconcileMentorAdditionalStudents(mentorId)
  const client = requireSupabase()
  return fetchAllRows<MentorAdditionalStudent>((from, to) => {
    let request = client
      .from("mentor_additional_students")
      .select(ADDITIONAL_SELECT)
      .eq("mentor_id", mentorId)
      .order("added_at", { ascending: false })
      .range(from, to)
    if (!options?.includeInactive) {
      request = request.eq("is_active", true)
    }
    return request
  })
}

export async function addMentorAdditionalStudents(studentIds: string[]): Promise<MentorAdditionalStudent[]> {
  const client = requireSupabase()
  const { data, error } = await client.rpc("add_mentor_additional_students", {
    p_student_ids: studentIds,
  })
  if (error) {
    throw new Error(error.message)
  }
  return (data as MentorAdditionalStudent[] | null) ?? []
}

export async function removeMentorAdditionalStudent(studentId: string): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.rpc("remove_mentor_additional_student", {
    p_student_id: studentId,
  })
  if (error) {
    throw new Error(error.message)
  }
}

function latestMentoringUpdate(
  notes: Array<{ updated_at: string }>,
  goals: Array<{ updated_at: string }>,
): string | null {
  const stamps = [...notes, ...goals].map((row) => row.updated_at).sort()
  return stamps.at(-1) ?? null
}

function nextMeetingAt(meetings: MentorMeetingView[], studentId: string, now = new Date()): string | null {
  const upcoming = meetings
    .filter(
      (meeting) =>
        meeting.student_id === studentId &&
        meeting.status === "scheduled" &&
        Date.parse(meeting.end_at) > now.getTime(),
    )
    .sort((left, right) => Date.parse(left.start_at) - Date.parse(right.start_at))
  return upcoming[0]?.start_at ?? null
}

export async function loadMentorAdditionalStudentRows(
  mentorId: string,
): Promise<MentorAdditionalStudentRow[]> {
  const [relationships, membership, meetings] = await Promise.all([
    listMentorAdditionalStudents(mentorId),
    listMentorOrganizationStudents(mentorId),
    listMentorMeetings(mentorId),
  ])
  if (relationships.length === 0) {
    return []
  }
  const studentIds = relationships.map((row) => row.student_id)
  const [students, allStudents] = await Promise.all([listStudentsByIds(studentIds), listStudents()])
  const studentsById = new Map(students.map((student) => [student.id, student]))
  const cohortByStudentId = new Map(
    allStudents.map((student) => [student.id, student.cohorts?.name ?? null]),
  )
  const organizationStudentIds = new Set(membership.map((row) => row.student_id))
  const range = lifetimeRange()
  const [pullRequests, issues, commits, notes, goals] = await Promise.all([
    listAllPullRequests({ studentIds, range }),
    listAllIssues({ studentIds, range }),
    listAllCommits({ studentIds, range }),
    listMentorStudentNotes({ mentorId, studentIds }),
    listMentorStudentGoals({ mentorId, studentIds }),
  ])

  return additionalStudentsOutsideOrganizations(relationships, organizationStudentIds)
    .map((relationship) => {
      const student = studentsById.get(relationship.student_id)
      if (!student || !student.is_active) {
        return null
      }
      const studentPullRequests = pullRequests.filter((item) => item.student_id === student.id)
      const studentIssues = issues.filter((item) => item.student_id === student.id)
      const studentCommits = commits.filter((item) => item.student_id === student.id)
      const studentNotes = notes.filter((item) => item.student_id === student.id)
      const studentGoals = goals.filter((item) => item.student_id === student.id)
      return {
        ...relationship,
        studentName: mentorStudentDisplayName(student),
        githubUsername: student.github_username,
        avatarUrl: student.avatar_url,
        cohortName: cohortByStudentId.get(student.id) ?? null,
        openPullRequests: studentPullRequests.filter((item) => item.state === "open" && !item.is_merged).length,
        mergedPullRequests: studentPullRequests.filter((item) => item.is_merged).length,
        lastActivityAt: lastGithubActivityAt(studentPullRequests, studentIssues, studentCommits),
        lastMentoringUpdate: latestMentoringUpdate(studentNotes, studentGoals),
        nextMeetingAt: nextMeetingAt(meetings, student.id),
        alsoOrganizationStudent: false,
      }
    })
    .filter((row): row is MentorAdditionalStudentRow => Boolean(row))
    .sort((left, right) => left.studentName.localeCompare(right.studentName))
}

export async function loadAdditionalMentorStudentWorkspace(
  mentorId: string,
  studentId: string,
  options?: { includeInactive?: boolean },
): Promise<AdminMentorStudentWorkspace | null> {
  const relationships = await listMentorAdditionalStudents(mentorId, options)
  if (!relationships.some((row) => row.student_id === studentId)) {
    return null
  }
  const students = await listStudentsByIds([studentId])
  const student = students[0]
  if (!student) {
    return null
  }
  const range = lifetimeRange()
  const [pullRequests, issues, commits, notes, goals, activity, organizations] = await Promise.all([
    listAllPullRequests({ studentIds: [studentId], range }),
    listAllIssues({ studentIds: [studentId], range }),
    listAllCommits({ studentIds: [studentId], range }),
    listMentorStudentNotes({ mentorId, studentId }),
    listMentorStudentGoals({ mentorId, studentId }),
    listStudentOrganizationActivity(studentId),
    listGsocOrganizations(),
  ])
  const reviews = await listMentorPrReviews({ mentorId, studentId })
  const events = await listMentorPrReviewEvents(reviews.map((review) => review.id))
  const reviewedPullRequests = sortPullRequestsForReview(attachReviews(pullRequests, reviews, events))
  const organizationNames = new Map(organizations.map((organization) => [organization.id, organization.name]))
  const pullRequestCounts = {
    total: pullRequests.length,
    open: pullRequests.filter((item) => item.state === "open" && !item.is_merged).length,
    merged: pullRequests.filter((item) => item.is_merged).length,
    closed: pullRequests.filter((item) => item.state === "closed" && !item.is_merged).length,
  }

  return {
    student: workspaceStudent(student),
    organizationId: ADDITIONAL_STUDENT_SCOPE,
    organizationName: "Additional student",
    stats: {
      totalPullRequests: pullRequestCounts.total,
      openPullRequests: pullRequestCounts.open,
      mergedPullRequests: pullRequestCounts.merged,
      closedPullRequests: pullRequestCounts.closed,
      totalIssues: issues.length,
      openIssues: issues.filter((item) => item.state === "open").length,
      closedIssues: issues.filter((item) => item.state === "closed").length,
      totalCommits: commits.length,
      organizationCount: activity.length,
      lastActivityAt: lastGithubActivityAt(pullRequests, issues, commits),
    },
    organizations: activity.map((row) => ({
      key: `gsoc:${row.organization_id}`,
      name: organizationNames.get(row.organization_id) ?? "Organization",
      kind: "gsoc" as const,
      repositoryCount: row.repository_count,
      pullRequestCount: row.open_pull_requests + row.merged_pull_requests + row.closed_pull_requests,
      mergedPullRequestCount: row.merged_pull_requests,
      openPullRequestCount: row.open_pull_requests,
    })),
    pullRequests: reviewedPullRequests,
    issues: [...issues].sort((left, right) => right.created_at_github.localeCompare(left.created_at_github)),
    commits: [...commits].sort((left, right) => right.authored_at.localeCompare(left.authored_at)),
    recentActivity: recentMentorActivity({ pullRequests, issues, commits }),
    notes,
    goals,
    mentoringSummary: {
      ...mentoringSummary(notes, goals),
      reviewedPullRequests: reviewedPullRequestCount(reviewedPullRequests),
    },
    legacyNotes: notes.filter((note) => note.organization_id === null),
    legacyGoals: goals.filter((goal) => goal.organization_id === null),
  }
}

function attachReviews(
  pullRequests: PullRequest[],
  reviews: MentorPrReview[],
  events: MentorPrReviewEvent[],
): MentorReviewedPullRequest[] {
  const reviewsByPr = new Map(reviews.map((review) => [review.pull_request_id, review]))
  const eventsByReview = new Map<string, MentorPrReviewEvent[]>()
  for (const event of events) {
    const current = eventsByReview.get(event.mentor_pr_review_id) ?? []
    current.push(event)
    eventsByReview.set(event.mentor_pr_review_id, current)
  }
  return pullRequests.map((pullRequest) => {
    const review = reviewsByPr.get(pullRequest.id) ?? null
    return {
      ...pullRequest,
      mentorReview: review,
      reviewEvents: review ? (eventsByReview.get(review.id) ?? []) : [],
    }
  })
}

export async function loadMentorCalendarAdditionalStudents(
  mentorId: string,
): Promise<CalendarStudentOption[]> {
  const [relationships, membership, organizations] = await Promise.all([
    listMentorAdditionalStudents(mentorId),
    listMentorOrganizationStudents(mentorId),
    listGsocOrganizations(),
  ])
  if (relationships.length === 0) {
    return []
  }
  const students = await listStudentsByIds(relationships.map((row) => row.student_id))
  const studentsById = new Map(students.map((student) => [student.id, student]))
  const organizationStudentIds = new Set(membership.map((row) => row.student_id))
  const organizationNames = new Map(organizations.map((organization) => [organization.id, organization.name]))
  const options: CalendarStudentOption[] = []

  for (const relationship of relationships) {
    const student = studentsById.get(relationship.student_id)
    if (!student || !student.is_active) {
      continue
    }
    if (organizationStudentIds.has(student.id)) {
      continue
    }
    const activity = await listStudentOrganizationActivity(student.id)
    options.push({
      studentId: student.id,
      studentName: mentorStudentDisplayName(student),
      githubUsername: student.github_username,
      additional: true,
      organizationStudent: false,
      organizations: activity.map((row) => ({
        organizationId: row.organization_id,
        organizationName: organizationNames.get(row.organization_id) ?? "Organization",
      })),
    })
  }

  return options.sort((left, right) => left.studentName.localeCompare(right.studentName))
}

function workspaceStudent(student: Student) {
  return {
    id: student.id,
    full_name: student.full_name,
    github_username: student.github_username,
    github_name: student.github_name,
    profile_url: student.profile_url,
    avatar_url: student.avatar_url,
    is_active: student.is_active,
    cohort_id: student.cohort_id,
    enrolled_at: student.enrolled_at,
    cohorts: null,
    assigned_at: student.enrolled_at,
  }
}
