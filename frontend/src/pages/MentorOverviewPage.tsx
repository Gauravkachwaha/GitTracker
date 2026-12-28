import { DashboardPage } from "@/pages/DashboardPage"

export function MentorOverviewPage() {
  return (
    <DashboardPage
      audience="mentor"
      studentProfileBasePath="/mentor/students"
      studentsListPath="/mentor/students"
    />
  )
}
