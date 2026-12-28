import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { MeetingFormDialog } from "@/components/calendar/MeetingFormDialog"

const students = [
  {
    studentId: "student-1",
    studentName: "Ada Lovelace",
    githubUsername: "adalovelace",
    organizations: [{ organizationId: "org-1", organizationName: "FOSSASIA" }],
  },
]

describe("MeetingFormDialog", () => {
  it("uses 24-hour start and end time selects", async () => {
    render(
      <MeetingFormDialog
        open
        students={students}
        saving={false}
        onOpenChange={vi.fn()}
        onSubmit={vi.fn()}
      />,
    )

    expect(screen.getByText("Start time (24 hours format)")).toBeInTheDocument()
    const startHour = screen.getByLabelText("Start time hour")
    expect(startHour).toHaveDisplayValue("10")
    expect(screen.getByLabelText("Start time minute")).toHaveDisplayValue("00")
    expect(screen.getByLabelText("End time hour")).toHaveDisplayValue("10")
    expect(screen.getByLabelText("End time minute")).toHaveDisplayValue("30")
    expect(startHour).toHaveTextContent("00")
    expect(startHour).toHaveTextContent("22")
    expect(startHour).toHaveTextContent("23")
    expect(screen.queryByText("AM")).not.toBeInTheDocument()
    expect(screen.queryByText("PM")).not.toBeInTheDocument()
    expect(screen.queryByDisplayValue("10:00 AM")).not.toBeInTheDocument()

    await userEvent.selectOptions(screen.getByLabelText("Start time hour"), "22")
    expect(screen.getByLabelText("Start time hour")).toHaveDisplayValue("22")
    expect(screen.getByLabelText("End time hour")).toHaveDisplayValue("22")
    expect(screen.getByLabelText("End time minute")).toHaveDisplayValue("30")
  })

  it("prefills the default agenda for a new meeting", () => {
    render(
      <MeetingFormDialog
        open
        students={students}
        saving={false}
        onOpenChange={vi.fn()}
        onSubmit={vi.fn()}
      />,
    )

    expect(screen.getByLabelText("Agenda")).toHaveDisplayValue(
      "general meetup to review open source activity.",
    )
  })

  it("defaults additional students to no organization", () => {
    render(
      <MeetingFormDialog
        open
        students={[
          {
            studentId: "student-2",
            studentName: "Grace Hopper",
            githubUsername: "ghopper",
            additional: true,
            organizationStudent: false,
            organizations: [],
          },
        ]}
        saving={false}
        onOpenChange={vi.fn()}
        onSubmit={vi.fn()}
      />,
    )

    expect(screen.getByRole("option", { name: "Grace Hopper (Additional student)" })).toBeInTheDocument()
    expect(screen.getByLabelText("Organization")).toHaveDisplayValue("No organization")
    expect(screen.queryByRole("option", { name: "All orgs" })).not.toBeInTheDocument()
  })
})
