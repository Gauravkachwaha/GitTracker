import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { MentorOverviewPage } from "@/pages/MentorOverviewPage"
import { loadMentorOrganizationDashboard } from "@/services/mentor-organization-workspace"
import type { AuthContextValue } from "@/types/auth"

const useAuthMock = vi.fn<() => AuthContextValue>()

vi.mock("@/hooks/auth-context", () => ({
  useAuth: () => useAuthMock(),
}))

vi.mock("@/services/mentor-organization-workspace", () => ({
  loadMentorOrganizationDashboard: vi.fn(),
  mentorStudentPath: (studentId: string) => `/mentor/students/${studentId}`,
}))

function mentorAuth(): AuthContextValue {
  return {
    status: "authenticated",
    session: null,
    user: null,
    role: "mentor",
    isAdmin: false,
    isMentor: true,
    mentor: {
      id: "mentor-1",
      user_id: "user-1",
      full_name: "Priya Shah",
      github_username: "priyashah",
      email: "priya@example.com",
      is_active: true,
    },
    error: null,
    signIn: vi.fn(),
    signOut: vi.fn(),
  }
}

const emptyDashboard = {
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

describe("MentorOverviewPage", () => {
  beforeEach(() => {
    useAuthMock.mockReturnValue(mentorAuth())
    vi.mocked(loadMentorOrganizationDashboard).mockResolvedValue(emptyDashboard)
  })

  it("shows the mentoring overview empty state", async () => {
    render(
      <MemoryRouter>
        <MentorOverviewPage />
      </MemoryRouter>,
    )

    expect(
      await screen.findByText(
        "You don't have any organizations assigned yet. Contact an administrator for organization allocation.",
      ),
    ).toBeInTheDocument()
    expect(screen.queryByText("Overview")).not.toBeInTheDocument()
    expect(screen.getByText("Quick activities")).toBeInTheDocument()
    expect(screen.getByText("Review PRs, add goals and notes")).toBeInTheDocument()
    expect(screen.queryByText("Goals approaching deadlines")).not.toBeInTheDocument()
    expect(screen.getByText("Student health")).toBeInTheDocument()
    expect(screen.queryByText("Cohort students")).not.toBeInTheDocument()
    expect(
      screen.queryByText("Assigned-organization reviews, goals, and recent mentoring notes."),
    ).not.toBeInTheDocument()
    expect(screen.queryByText("Awaiting review")).not.toBeInTheDocument()
    expect(screen.queryByText("Organizations", { exact: true })).not.toBeInTheDocument()
    expect(loadMentorOrganizationDashboard).toHaveBeenCalledWith("mentor-1")
  })

  it("shows assigned-organization reviews, goals, and check-in reminders", async () => {
    vi.mocked(loadMentorOrganizationDashboard).mockResolvedValue({
      ...emptyDashboard,
      assignedStudentCount: 1,
      assignedOrganizationCount: 1,
      openPullRequestCount: 2,
      mergedPullRequestCount: 1,
      organizationCount: 1,
      reviewSummary: {
        openPullRequests: 2,
        reviewedPullRequests: 1,
        pendingPullRequests: 1,
        completionPercent: 50,
      },
      pendingReviews: [
        {
          pullRequestId: "pr-open",
          studentId: "student-1",
          studentName: "Ada Lovelace",
          repository: "numpy/numpy",
          number: 12,
          title: "Open change",
          htmlUrl: "https://github.com/numpy/numpy/pull/12",
          createdAt: "2026-12-01T00:00:00.000Z",
          openFor: "Open for 21 days",
          organizationId: "org-1",
        },
      ],
      recentlyUpdatedRecords: [
        {
          studentId: "student-1",
          studentName: "Ada Lovelace",
          updatedAt: "2026-12-20T10:00:00.000Z",
        },
      ],
      approachingGoals: [
        {
          goalId: "goal-soon",
          studentId: "student-1",
          studentName: "Ada Lovelace",
          title: "Finish docs follow-up",
          dueDate: "2026-12-24",
          status: "pending",
          priority: "medium",
          organizationId: "org-1",
        },
      ],
      overdueGoals: [
        {
          goalId: "goal-late",
          studentId: "student-1",
          studentName: "Ada Lovelace",
          title: "Open a second pull request",
          dueDate: "2026-12-01",
          status: "pending",
          priority: "high",
          organizationId: "org-1",
        },
      ],
      studentsNeedingCheckIn: [
        {
          studentId: "student-1",
          studentName: "Ada Lovelace",
          lastNoteAt: null,
        },
      ],
      recentlyUpdatedStudents: [
        {
          id: "student-1",
          full_name: "Ada Lovelace",
          github_username: "adalovelace",
          github_name: null,
          profile_url: "https://github.com/adalovelace",
          avatar_url: null,
          is_active: true,
          cohort_id: "cohort-1",
          cohorts: { id: "cohort-1", name: "Alpha" },
          assigned_at: "2026-12-22T00:00:00.000Z",
          assignment_id: "student-1",
          stats: {
            totalPullRequests: 4,
            openPullRequests: 2,
            mergedPullRequests: 1,
            closedPullRequests: 1,
            totalIssues: 0,
            openIssues: 0,
            closedIssues: 0,
            totalCommits: 3,
            organizationCount: 1,
            lastActivityAt: "2026-12-20T00:00:00.000Z",
          },
          reviewedPullRequests: 1,
          pendingPullRequests: 1,
          openGoals: 2,
          overdueGoals: 1,
          noteCount: 1,
          lastNoteAt: "2026-12-20T10:00:00.000Z",
        },
      ],
      students: [
        {
          id: "student-1",
          full_name: "Ada Lovelace",
          github_username: "adalovelace",
          github_name: null,
          profile_url: "https://github.com/adalovelace",
          avatar_url: null,
          is_active: true,
          cohort_id: "cohort-1",
          cohorts: { id: "cohort-1", name: "Alpha" },
          assigned_at: "2026-12-22T00:00:00.000Z",
          assignment_id: "student-1",
          stats: {
            totalPullRequests: 4,
            openPullRequests: 2,
            mergedPullRequests: 1,
            closedPullRequests: 1,
            totalIssues: 0,
            openIssues: 0,
            closedIssues: 0,
            totalCommits: 3,
            organizationCount: 1,
            lastActivityAt: "2026-12-20T00:00:00.000Z",
          },
          reviewedPullRequests: 1,
          pendingPullRequests: 1,
          openGoals: 2,
          overdueGoals: 1,
          noteCount: 1,
          lastNoteAt: "2026-12-20T10:00:00.000Z",
        },
      ],
    })

    render(
      <MemoryRouter>
        <MentorOverviewPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText("50%")).toBeInTheDocument()
    expect(screen.queryByText("Share of open pull requests marked reviewed")).not.toBeInTheDocument()
    expect(screen.queryByText("Cohort students")).not.toBeInTheDocument()
    expect(
      screen.queryByText("Assigned-organization reviews, goals, and recent mentoring notes."),
    ).not.toBeInTheDocument()
    expect(screen.queryByText("Awaiting review")).not.toBeInTheDocument()
    expect(screen.queryByText("Organizations", { exact: true })).not.toBeInTheDocument()
    expect(screen.queryByText("Overview")).not.toBeInTheDocument()
    expect(screen.getByText("Quick activities")).toBeInTheDocument()
    expect(screen.getByText("Student health")).toBeInTheDocument()
    expect(screen.getByText("Assigned organizations")).toBeInTheDocument()
    expect(
      screen.getByText("Assigned organizations").compareDocumentPosition(screen.getByText("Quick activities")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      screen.getByText("Quick activities").compareDocumentPosition(screen.getByText("Review PRs, add goals and notes")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      screen.getByText("Review PRs, add goals and notes").compareDocumentPosition(screen.getByText("Student health")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      screen.getByText("Student health").compareDocumentPosition(screen.getByText("Students to check in with")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(screen.queryByText("Pending PR Reviews")).not.toBeInTheDocument()
    expect(screen.queryByText("Review PRs", { exact: true })).not.toBeInTheDocument()
    expect(screen.getByText("Review PRs, add goals and notes")).toBeInTheDocument()
    expect(screen.getByText("1 pull request")).toBeInTheDocument()
    expect(
      screen.getAllByRole("link", { name: "Ada Lovelace" }).some((link) => link.getAttribute("href") === "/mentor/students/student-1"),
    ).toBe(true)
    expect(screen.queryByRole("link", { name: /Open change/ })).not.toBeInTheDocument()
    expect(screen.getByText("Recently updated student records")).toBeInTheDocument()
    expect(screen.queryByText("Latest note or goal changes for assigned students.")).not.toBeInTheDocument()
    expect(screen.queryByText("Recently updated students")).not.toBeInTheDocument()
    expect(screen.queryByText("Ordered by the latest stored GitHub activity.")).not.toBeInTheDocument()
    expect(screen.getByText("Students to check in with")).toBeInTheDocument()
    expect(screen.queryByText(/This is a reminder to check in, not a performance judgment/)).not.toBeInTheDocument()
    expect(screen.queryByText("Goals approaching deadlines")).not.toBeInTheDocument()
    expect(screen.queryByText("Open goals that are overdue or due within the next 7 days.")).not.toBeInTheDocument()
    expect(screen.queryByText("Overdue goals")).not.toBeInTheDocument()
    expect(screen.queryByText("Open goals whose due date has passed.")).not.toBeInTheDocument()
    expect(screen.queryByText("No open goals are overdue.")).not.toBeInTheDocument()
    expect(screen.queryByText(/Overdue 2026-12-01/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Due 2026-12-24/)).not.toBeInTheDocument()
    expect(screen.queryByRole("link", { name: /Finish docs follow-up/ })).not.toBeInTheDocument()
    expect(screen.queryByRole("link", { name: /Open a second pull request/ })).not.toBeInTheDocument()
    expect(screen.getByRole("link", { name: "My Students" })).toHaveAttribute("href", "/mentor/students")
    expect(screen.queryByRole("button", { name: "Expand" })).not.toBeInTheDocument()
  })

  it("shows three review students until Expand is clicked", async () => {
    vi.mocked(loadMentorOrganizationDashboard).mockResolvedValue({
      ...emptyDashboard,
      assignedStudentCount: 4,
      assignedOrganizationCount: 1,
      pendingReviews: [
        pendingReview("student-1", "Ada Lovelace", "pr-1"),
        pendingReview("student-2", "Alan Turing", "pr-2"),
        pendingReview("student-3", "Grace Hopper", "pr-3"),
        pendingReview("student-4", "Katherine Johnson", "pr-4"),
      ],
    })

    render(
      <MemoryRouter>
        <MentorOverviewPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText("Ada Lovelace")).toBeInTheDocument()
    expect(screen.getByText("Grace Hopper")).toBeInTheDocument()
    expect(screen.queryByText("Katherine Johnson")).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Expand" }))
    expect(screen.getByText("Katherine Johnson")).toBeInTheDocument()

    await userEvent.click(screen.getByRole("button", { name: "Show less" }))
    expect(screen.queryByText("Katherine Johnson")).not.toBeInTheDocument()
  })
})

function pendingReview(studentId: string, studentName: string, pullRequestId: string) {
  return {
    pullRequestId,
    studentId,
    studentName,
    repository: "numpy/numpy",
    number: 12,
    title: "Open change",
    htmlUrl: "https://github.com/numpy/numpy/pull/12",
    createdAt: "2026-12-01T00:00:00.000Z",
    openFor: "Open for 21 days",
    organizationId: "org-1",
  }
}
