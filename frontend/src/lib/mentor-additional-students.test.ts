import { describe, expect, it } from "vitest"

import {
  additionalStudentSearchMatch,
  additionalStudentsOutsideOrganizations,
  mentorStudentCategoryCounts,
} from "@/lib/mentor-additional-students"

describe("mentor additional students", () => {
  it("counts unique students without double-counting overlap", () => {
    expect(mentorStudentCategoryCounts(["a", "b"], ["b", "c"])).toEqual({
      organizationStudents: 2,
      additionalStudents: 2,
      totalUniqueStudents: 3,
      overlapStudents: 1,
    })
  })

  it("keeps current organization students out of the additional student list", () => {
    expect(
      additionalStudentsOutsideOrganizations(
        [{ student_id: "b" }, { student_id: "c" }],
        ["a", "b"],
      ),
    ).toEqual([{ student_id: "c" }])
  })

  it("matches additional student search by name, username, or cohort", () => {
    const student = {
      studentName: "Ada Lovelace",
      githubUsername: "adalovelace",
      cohortName: "Achiever Track",
    }
    expect(additionalStudentSearchMatch(student, "ada")).toBe(true)
    expect(additionalStudentSearchMatch(student, "LOVELACE")).toBe(true)
    expect(additionalStudentSearchMatch(student, "achiever")).toBe(true)
    expect(additionalStudentSearchMatch(student, "numfocus")).toBe(false)
  })
})
