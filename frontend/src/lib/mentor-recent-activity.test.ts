import { describe, expect, it } from "vitest"

import {
  latestGoalsForStudent,
  latestNoteForStudent,
  sortRecentStudents,
} from "@/lib/mentor-recent-activity"
import type { MentorStudentGoal, MentorStudentNote } from "@/types/database"

const goal = (id: string, studentId: string, updatedAt: string): MentorStudentGoal => ({
  id,
  mentor_id: "mentor-1",
  student_id: studentId,
  organization_id: "org-1",
  title: id,
  description: null,
  status: "pending",
  priority: "medium",
  due_date: null,
  completed_at: null,
  created_by: "user-1",
  created_at: updatedAt,
  updated_at: updatedAt,
})

const note = (id: string, studentId: string, createdAt: string): MentorStudentNote => ({
  id,
  mentor_id: "mentor-1",
  student_id: studentId,
  organization_id: "org-1",
  note_type: "general",
  title: id,
  content: id,
  created_by: "user-1",
  created_at: createdAt,
  updated_at: createdAt,
})

describe("mentor recent activity", () => {
  it("sorts unique students by name", () => {
    expect(
      sortRecentStudents([
        { studentId: "student-2", studentName: "Grace Hopper" },
        { studentId: "student-1", studentName: "Ada Lovelace" },
        { studentId: "student-1", studentName: "Ada Lovelace" },
      ]),
    ).toEqual([
      { studentId: "student-1", studentName: "Ada Lovelace" },
      { studentId: "student-2", studentName: "Grace Hopper" },
    ])
  })

  it("keeps the latest goals and note for one student", () => {
    expect(
      latestGoalsForStudent(
        [
          goal("old", "student-1", "2026-12-10T00:00:00.000Z"),
          goal("new", "student-1", "2026-12-20T00:00:00.000Z"),
          goal("other", "student-2", "2026-12-21T00:00:00.000Z"),
          goal("mid", "student-1", "2026-12-15T00:00:00.000Z"),
          goal("older", "student-1", "2026-12-01T00:00:00.000Z"),
        ],
        "student-1",
      ).map((item) => item.id),
    ).toEqual(["new", "mid", "old"])

    expect(
      latestNoteForStudent(
        [
          note("older-note", "student-1", "2026-12-10T00:00:00.000Z"),
          note("latest-note", "student-1", "2026-12-20T00:00:00.000Z"),
          note("other-note", "student-2", "2026-12-21T00:00:00.000Z"),
        ],
        "student-1",
      )?.id,
    ).toBe("latest-note")
  })
})
