import type { MentorStudentGoal, MentorStudentNote } from "@/types/database"

export const RECENT_GOAL_COUNT = 3

export type MentorRecentStudent = {
  studentId: string
  studentName: string
}

export function sortRecentStudents(students: MentorRecentStudent[]): MentorRecentStudent[] {
  const unique = new Map<string, MentorRecentStudent>()
  for (const student of students) {
    if (!unique.has(student.studentId)) {
      unique.set(student.studentId, student)
    }
  }
  return [...unique.values()].sort((left, right) => left.studentName.localeCompare(right.studentName))
}

export function latestGoalsForStudent(
  goals: MentorStudentGoal[],
  studentId: string,
  limit = RECENT_GOAL_COUNT,
): MentorStudentGoal[] {
  return goals
    .filter((goal) => goal.student_id === studentId)
    .sort((left, right) => right.updated_at.localeCompare(left.updated_at) || right.created_at.localeCompare(left.created_at))
    .slice(0, limit)
}

export function latestNoteForStudent(notes: MentorStudentNote[], studentId: string): MentorStudentNote | null {
  return (
    notes
      .filter((note) => note.student_id === studentId)
      .sort(
        (left, right) => right.created_at.localeCompare(left.created_at) || right.updated_at.localeCompare(left.updated_at),
      )[0] ?? null
  )
}
