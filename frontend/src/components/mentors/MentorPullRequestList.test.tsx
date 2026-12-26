import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { MentorPullRequestList } from "@/components/mentors/MentorPullRequestList"
import { listMentorPrReviewEvents, setMentorPrReviewStatus } from "@/services/mentor-pr-reviews"
import type { MentorReviewedPullRequest } from "@/services/mentor-workspace"

vi.mock("@/services/mentor-pr-reviews", () => ({
  setMentorPrReviewStatus: vi.fn(),
  listMentorPrReviewEvents: vi.fn(),
}))

function pullRequest(
  overrides: Partial<MentorReviewedPullRequest> & Pick<MentorReviewedPullRequest, "id" | "title" | "state" | "is_merged">,
): MentorReviewedPullRequest {
  return {
    github_pr_id: 1,
    student_id: "student-1",
    repository_id: "repo-1",
    number: 12,
    is_draft: false,
    created_at_github: "2026-12-01T00:00:00.000Z",
    updated_at_github: "2026-12-10T00:00:00.000Z",
    closed_at: overrides.is_merged || overrides.state === "closed" ? "2026-12-10T00:00:00.000Z" : null,
    merged_at: overrides.is_merged ? "2026-12-10T00:00:00.000Z" : null,
    html_url: `https://github.com/numpy/numpy/pull/${overrides.number ?? 12}`,
    repositories: { full_name: "numpy/numpy", html_url: "https://github.com/numpy/numpy" },
    mentorReview: null,
    reviewEvents: [],
    ...overrides,
  }
}

async function chooseFilter(user: ReturnType<typeof userEvent.setup>, label: string, option: string) {
  await user.click(screen.getByRole("combobox", { name: label }))
  await user.click(await screen.findByRole("option", { name: option }))
}

describe("MentorPullRequestList", () => {
  beforeEach(() => {
    vi.mocked(setMentorPrReviewStatus).mockReset()
    vi.mocked(listMentorPrReviewEvents).mockReset()
    HTMLElement.prototype.hasPointerCapture = () => false
    HTMLElement.prototype.setPointerCapture = () => {}
    HTMLElement.prototype.releasePointerCapture = () => {}
    HTMLElement.prototype.scrollIntoView = () => {}
  })

  it("does not treat a merged pull request as reviewed", () => {
    render(
      <MentorPullRequestList
        canReview
        organizationId="org-1"
        pullRequests={[
          pullRequest({ id: "pr-merged", title: "Merged change", state: "closed", is_merged: true, number: 11 }),
        ]}
      />,
    )

    expect(screen.getByRole("button", { name: "Mark #11 as reviewed" })).toHaveAttribute("aria-pressed", "false")
    expect(screen.queryByRole("button", { name: "Mark #11 as pending" })).not.toBeInTheDocument()
    expect(screen.queryByText("Created")).not.toBeInTheDocument()
    expect(screen.queryByText("Last updated")).not.toBeInTheDocument()
    expect(screen.queryByRole("columnheader", { name: "Review" })).not.toBeInTheDocument()
  })

  it("marks a pull request reviewed and can undo it", async () => {
    const user = userEvent.setup()
    vi.mocked(setMentorPrReviewStatus)
      .mockResolvedValueOnce({
        id: "review-1",
        mentor_id: "mentor-1",
        student_id: "student-1",
        pull_request_id: "pr-open",
        organization_id: "org-1",
        status: true,
        reviewed_at: "2026-12-22T10:00:00.000Z",
        reviewed_by: "user-1",
        created_at: "2026-12-22T10:00:00.000Z",
        updated_at: "2026-12-22T10:00:00.000Z",
      })
      .mockResolvedValueOnce({
        id: "review-1",
        mentor_id: "mentor-1",
        student_id: "student-1",
        pull_request_id: "pr-open",
        organization_id: "org-1",
        status: false,
        reviewed_at: null,
        reviewed_by: "user-1",
        created_at: "2026-12-22T10:00:00.000Z",
        updated_at: "2026-12-22T11:00:00.000Z",
      })
    vi.mocked(listMentorPrReviewEvents).mockResolvedValue([])

    render(
      <MentorPullRequestList
        canReview
        organizationId="org-1"
        pullRequests={[
          pullRequest({ id: "pr-open", title: "Open change", state: "open", is_merged: false }),
        ]}
      />,
    )

    await user.click(screen.getByRole("button", { name: "Mark #12 as reviewed" }))
    expect(setMentorPrReviewStatus).toHaveBeenCalledWith("pr-open", true, "org-1")
    expect(await screen.findByRole("button", { name: "Mark #12 as pending" })).toHaveAttribute(
      "aria-pressed",
      "true",
    )

    await user.click(screen.getByRole("button", { name: "Mark #12 as pending" }))
    expect(setMentorPrReviewStatus).toHaveBeenCalledWith("pr-open", false, "org-1")
    expect(await screen.findByRole("button", { name: "Mark #12 as reviewed" })).toHaveAttribute(
      "aria-pressed",
      "false",
    )
  })

  it("combines state and review filters", async () => {
    const user = userEvent.setup()
    render(
      <MentorPullRequestList
        pullRequests={[
          pullRequest({
            id: "pr-open",
            title: "Open change",
            state: "open",
            is_merged: false,
            mentorReview: {
              id: "review-1",
              mentor_id: "mentor-1",
              student_id: "student-1",
              pull_request_id: "pr-open",
              organization_id: "org-1",
              status: true,
              reviewed_at: "2026-12-22T10:00:00.000Z",
              reviewed_by: "user-1",
              created_at: "2026-12-22T10:00:00.000Z",
              updated_at: "2026-12-22T10:00:00.000Z",
            },
          }),
          pullRequest({
            id: "pr-merged",
            title: "Merged change",
            state: "closed",
            is_merged: true,
            number: 11,
          }),
        ]}
      />,
    )

    await chooseFilter(user, "State", "Open")
    await chooseFilter(user, "Review", "Reviewed")
    expect(screen.getByRole("link", { name: "Open change" })).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "Merged change" })).not.toBeInTheDocument()
  })

  it("lists reviewed pull requests last for mentors and first for admins", () => {
    const rows = [
      pullRequest({
        id: "pr-reviewed",
        title: "Reviewed change",
        state: "open",
        is_merged: false,
        number: 13,
        mentorReview: {
          id: "review-1",
          mentor_id: "mentor-1",
          student_id: "student-1",
          pull_request_id: "pr-reviewed",
          organization_id: "org-1",
          status: true,
          reviewed_at: "2026-12-22T10:00:00.000Z",
          reviewed_by: "user-1",
          created_at: "2026-12-22T10:00:00.000Z",
          updated_at: "2026-12-22T10:00:00.000Z",
        },
      }),
      pullRequest({ id: "pr-open", title: "Open change", state: "open", is_merged: false }),
    ]

    const { rerender } = render(<MentorPullRequestList canReview organizationId="org-1" pullRequests={rows} />)
    const mentorTitles = screen.getAllByRole("row").slice(1).map((row) => within(row).getAllByRole("link")[0]?.textContent)
    expect(mentorTitles).toEqual(["Open change", "Reviewed change"])
    expect(screen.getByRole("button", { name: "Mark #13 as pending" })).toBeInTheDocument()

    rerender(<MentorPullRequestList reviewedFirst pullRequests={rows} />)
    const adminTitles = screen.getAllByRole("row").slice(1).map((row) => within(row).getAllByRole("link")[0]?.textContent)
    expect(adminTitles).toEqual(["Reviewed change", "Open change"])
    expect(screen.getByRole("button", { name: "Reviewed #13" })).toBeDisabled()
    expect(screen.queryByText("Reviewed pull requests are listed first.")).not.toBeInTheDocument()
    expect(screen.getByText("Green pull requests have been reviewed by the mentor.")).toBeInTheDocument()
  })
})
