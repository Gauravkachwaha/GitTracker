import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { MentorMentoringSummary } from "@/components/mentors/MentorMentoringSummary"
import type { MentoringSummary } from "@/lib/mentor-mentoring"

const summary: MentoringSummary = {
  totalGoals: 4,
  completedGoals: 3,
  pendingGoals: 5,
  overdueGoals: 0,
  reviewedPullRequests: 0,
  totalNotes: 6,
  lastMentoringUpdate: "2026-12-20T10:00:00.000Z",
}

describe("MentorMentoringSummary", () => {
  it("counts reviewed pull requests from the student pull request list", () => {
    render(
      <MentorMentoringSummary
        summary={summary}
        pullRequests={[
          { mentorReview: { status: true } },
          { mentorReview: { status: false } },
          { mentorReview: null },
        ]}
        lastMeetOn="26/12/2026 12:15"
      />,
    )

    expect(screen.getByText("PRs reviewed")).toBeInTheDocument()
    expect(screen.getByText("1")).toBeInTheDocument()
    expect(screen.getByText("Last meet on")).toBeInTheDocument()
    expect(screen.getByText("26/12/2026 12:15")).toBeInTheDocument()
    expect(screen.queryByText("Meets taken")).not.toBeInTheDocument()
    expect(screen.queryByText("Pending goals")).not.toBeInTheDocument()
    expect(screen.queryByText("undefined")).not.toBeInTheDocument()
  })

  it("shows an em dash when the mentor has not met the student", () => {
    render(<MentorMentoringSummary summary={summary} pullRequests={[]} />)

    expect(screen.getByText("Last meet on")).toBeInTheDocument()
    expect(screen.getByText("—")).toBeInTheDocument()
  })

  it("does not render undefined when the loaded summary is missing the reviewed count", () => {
    render(
      <MentorMentoringSummary
        summary={{ ...summary, reviewedPullRequests: undefined as unknown as number }}
        pullRequests={[{ mentorReview: { status: true } }, { mentorReview: { status: true } }]}
      />,
    )

    expect(screen.getByText("PRs reviewed")).toBeInTheDocument()
    expect(screen.getByText("2")).toBeInTheDocument()
    expect(screen.queryByText("undefined")).not.toBeInTheDocument()
  })
})
