import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { MentorHomePage } from "@/pages/MentorHomePage"
import { listAllPullRequests } from "@/services/contributions"
import {
  addMentorAdditionalStudents,
  loadMentorAdditionalStudentRows,
} from "@/services/mentor-additional-students"
import { loadMentorOrganizationDashboard } from "@/services/mentor-organization-workspace"
import { listStudents } from "@/services/students"
import type { AuthContextValue } from "@/types/auth"

const useAuthMock = vi.fn<() => AuthContextValue>()

vi.mock("@/hooks/auth-context", () => ({
  useAuth: () => useAuthMock(),
}))

vi.mock("@/services/mentor-organization-workspace", async () => {
  const actual = await vi.importActual<typeof import("@/services/mentor-organization-workspace")>(
    "@/services/mentor-organization-workspace",
  )
  return {
    ...actual,
    loadMentorOrganizationDashboard: vi.fn(),
  }
})

vi.mock("@/services/mentor-additional-students", () => ({
  loadMentorAdditionalStudentRows: vi.fn(),
  addMentorAdditionalStudents: vi.fn(),
  removeMentorAdditionalStudent: vi.fn(),
}))

vi.mock("@/services/students", () => ({
  listStudents: vi.fn(),
}))

vi.mock("@/services/contributions", () => ({
  listAllPullRequests: vi.fn(),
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

const ada = {
  id: "student-1",
  cohort_id: "cohort-1",
  github_username: "adalovelace",
  github_user_id: 1,
  full_name: "Ada Lovelace",
  github_name: null,
  avatar_url: null,
  profile_url: "https://github.com/adalovelace",
  is_active: true,
  enrolled_at: "2026-12-01T00:00:00.000Z",
  created_at: "2026-12-01T00:00:00.000Z",
  updated_at: "2026-12-01T00:00:00.000Z",
  openPullRequests: 2,
  reviewedPullRequests: 1,
  mergedPullRequests: 3,
  lastActivityAt: "2026-12-20T00:00:00.000Z",
}

const additionalStudent = {
  id: "rel-1",
  mentor_id: "mentor-1",
  student_id: "student-2",
  added_at: "2026-12-20T00:00:00.000Z",
  added_by: "user-1",
  is_active: true,
  removed_at: null,
  removed_by: null,
  created_at: "2026-12-20T00:00:00.000Z",
  updated_at: "2026-12-20T00:00:00.000Z",
  studentName: "Grace Hopper",
  githubUsername: "ghopper",
  avatarUrl: null,
  cohortName: "Alpha",
  openPullRequests: 1,
  mergedPullRequests: 2,
  lastActivityAt: "2026-12-21T00:00:00.000Z",
  lastMentoringUpdate: "2026-12-22T00:00:00.000Z",
  nextMeetingAt: null,
  alsoOrganizationStudent: false,
}

describe("MentorHomePage", () => {
  beforeEach(() => {
    useAuthMock.mockReturnValue(mentorAuth())
    vi.mocked(loadMentorOrganizationDashboard).mockResolvedValue(emptyDashboard)
    vi.mocked(loadMentorAdditionalStudentRows).mockResolvedValue([])
    vi.mocked(listStudents).mockResolvedValue([])
    vi.mocked(listAllPullRequests).mockResolvedValue([])
  })

  it("shows the assigned organization empty state", async () => {
    render(
      <MemoryRouter>
        <MentorHomePage />
      </MemoryRouter>,
    )

    expect(screen.getByText("My Students")).toBeInTheDocument()
    expect(
      screen.queryByText(
        "Organization students appear through assigned organizations. Additional students are added by you.",
      ),
    ).not.toBeInTheDocument()
    expect(
      await screen.findByText(
        "You don't have any organizations assigned yet. Contact an administrator for organization allocation.",
      ),
    ).toBeInTheDocument()
    expect(loadMentorOrganizationDashboard).toHaveBeenCalledWith("mentor-1")
    expect(screen.queryByText("Organization Students")).not.toBeInTheDocument()
    expect(
      screen.getByText(
        "Students appear here when they have contribution activity in an organization assigned to you.",
      ),
    ).toBeInTheDocument()
    expect(screen.getByText("Additional Students")).toBeInTheDocument()
    expect(screen.getByText("No additional students")).toBeInTheDocument()
  })

  it("shows unique student boxes like the admin mentor profile", async () => {
    vi.mocked(loadMentorOrganizationDashboard).mockResolvedValue({
      ...emptyDashboard,
      assignedStudentCount: 1,
      assignedOrganizationCount: 2,
      organizationCount: 2,
      organizationGroups: [
        {
          organizationId: "org-1",
          organizationName: "Org A",
          students: [ada],
        },
        {
          organizationId: "org-2",
          organizationName: "Org B",
          students: [
            {
              ...ada,
              openPullRequests: 1,
              mergedPullRequests: 1,
            },
          ],
        },
      ],
    })

    render(
      <MemoryRouter>
        <MentorHomePage />
      </MemoryRouter>,
    )

    expect(await screen.findByText("Ada Lovelace")).toBeInTheDocument()
    expect(screen.getByText("@adalovelace")).toBeInTheDocument()
    expect(screen.getByText("Org A, Org B")).toBeInTheDocument()
    expect(screen.getByText("3 open PRs · 4 merged PRs")).toBeInTheDocument()
    expect(screen.queryByText("Reviewed")).not.toBeInTheDocument()
    expect(screen.queryByText("Last activity")).not.toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "Open organization" })).not.toBeInTheDocument()
    const studentLink = screen.getByRole("link", { name: /Ada Lovelace/ })
    expect(studentLink).toHaveAttribute("href", "/mentor/students/student-1")
    expect(screen.getAllByText("Ada Lovelace")).toHaveLength(1)
  })

  it("filters student boxes by search", async () => {
    const user = userEvent.setup()
    vi.mocked(loadMentorOrganizationDashboard).mockResolvedValue({
      ...emptyDashboard,
      assignedStudentCount: 1,
      assignedOrganizationCount: 1,
      organizationCount: 1,
      organizationGroups: [
        {
          organizationId: "org-1",
          organizationName: "Org A",
          students: [ada],
        },
      ],
    })

    render(
      <MemoryRouter>
        <MentorHomePage />
      </MemoryRouter>,
    )

    expect(await screen.findByText("Ada Lovelace")).toBeInTheDocument()
    await user.type(screen.getByLabelText("Search students or organizations"), "missing")
    expect(screen.getByText("No matching students")).toBeInTheDocument()
    expect(screen.queryByText("Ada Lovelace")).not.toBeInTheDocument()
  })

  it("shows additional students separately and can add an existing student", async () => {
    const user = userEvent.setup()
    vi.mocked(loadMentorAdditionalStudentRows).mockResolvedValue([additionalStudent])
    vi.mocked(listStudents).mockResolvedValue([
      {
        id: "student-3",
        cohort_id: "cohort-1",
        github_username: "alan-turing",
        github_user_id: 3,
        full_name: "Alan Turing",
        github_name: null,
        avatar_url: null,
        profile_url: "https://github.com/alan-turing",
        is_active: true,
        enrolled_at: "2026-12-01T00:00:00.000Z",
        created_at: "2026-12-01T00:00:00.000Z",
        updated_at: "2026-12-01T00:00:00.000Z",
        cohorts: { id: "cohort-1", name: "Alpha", is_active: true },
        student_sync_states: null,
      },
    ])
    vi.mocked(addMentorAdditionalStudents).mockResolvedValue([])

    render(
      <MemoryRouter>
        <MentorHomePage />
      </MemoryRouter>,
    )

    expect(await screen.findByText("Grace Hopper")).toBeInTheDocument()
    expect(screen.getByText("@ghopper")).toBeInTheDocument()
    expect(screen.getByText("1 open PR · 2 merged PRs")).toBeInTheDocument()
    expect(screen.queryByRole("table")).not.toBeInTheDocument()
    expect(screen.getByRole("link", { name: /Grace Hopper/ })).toHaveAttribute(
      "href",
      "/mentor/students/student-2",
    )
    expect(
      screen.queryByText("Organization students 0 · Additional students 1 · Total unique students 1"),
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Add Students" }))
    expect(await screen.findByText("Alan Turing")).toBeInTheDocument()
    await user.click(screen.getByRole("checkbox"))
    await user.click(screen.getByRole("button", { name: "Add selected students" }))
    expect(addMentorAdditionalStudents).toHaveBeenCalledWith(["student-3"])
  })
})
