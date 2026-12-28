import { useMemo, useState } from "react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import {
  additionalStudentSearchMatch,
  type AddStudentCandidate,
} from "@/lib/mentor-additional-students"

export function AddAdditionalStudentsDialog({
  open,
  candidates,
  saving,
  error,
  onOpenChange,
  onConfirm,
}: {
  open: boolean
  candidates: AddStudentCandidate[]
  saving: boolean
  error: string | null
  onOpenChange: (open: boolean) => void
  onConfirm: (studentIds: string[]) => Promise<void>
}) {
  const [search, setSearch] = useState("")
  const [selected, setSelected] = useState<string[]>([])

  const visible = useMemo(
    () => candidates.filter((student) => additionalStudentSearchMatch(student, search)),
    [candidates, search],
  )

  function toggle(student: AddStudentCandidate) {
    if (student.alreadyOrganizationStudent || student.alreadyAdditionalStudent) {
      return
    }
    setSelected((current) =>
      current.includes(student.studentId)
        ? current.filter((id) => id !== student.studentId)
        : [...current, student.studentId],
    )
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setSearch("")
          setSelected([])
        }
        onOpenChange(next)
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add Students</DialogTitle>
          <DialogDescription>
            Search existing GitTracker students and add them as additional mentoring students.
          </DialogDescription>
        </DialogHeader>
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by name or GitHub username"
          aria-label="Search students to add"
        />
        <div className="max-h-72 space-y-2 overflow-y-auto">
          {visible.length === 0 ? (
            <p className="text-sm text-muted-foreground">No matching students.</p>
          ) : (
            visible.map((student) => {
              const blocked = student.alreadyOrganizationStudent || student.alreadyAdditionalStudent
              return (
                <label
                  key={student.studentId}
                  className="flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2 text-sm"
                >
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={selected.includes(student.studentId)}
                    disabled={blocked}
                    onChange={() => toggle(student)}
                  />
                  <span className="min-w-0">
                    <span className="block font-medium">{student.studentName}</span>
                    <span className="block text-muted-foreground">
                      @{student.githubUsername}
                      {student.cohortName ? ` · ${student.cohortName}` : ""}
                    </span>
                    <span className="block text-muted-foreground">
                      {student.openPullRequests} open PR{student.openPullRequests === 1 ? "" : "s"}
                      {` · ${student.mergedPullRequests} merged PR${student.mergedPullRequests === 1 ? "" : "s"}`}
                    </span>
                    {student.alreadyOrganizationStudent ? (
                      <span className="block text-muted-foreground">
                        Already available through an assigned organization.
                      </span>
                    ) : null}
                    {student.alreadyAdditionalStudent ? (
                      <span className="block text-muted-foreground">Already added.</span>
                    ) : null}
                  </span>
                </label>
              )
            })
          )}
        </div>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={saving || selected.length === 0}
            onClick={() => void onConfirm(selected)}
          >
            Add selected students
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
