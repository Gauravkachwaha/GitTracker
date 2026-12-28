import { useMemo, useState } from "react"

import { FilterSelect } from "@/components/filters/FilterSelect"
import { EmptyState } from "@/components/layout/EmptyState"
import { ConfirmDialog } from "@/components/mentors/ConfirmDialog"
import { MentorNoteFormDialog, type MentorNoteFormValues } from "@/components/mentors/MentorNoteFormDialog"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { formatUtcDateTime } from "@/lib/dates"
import {
  NOTE_TYPE_OPTIONS,
  filterNotesByType,
  noteTypeLabel,
  sortNotesNewestFirst,
  type NoteTypeFilter,
} from "@/lib/mentor-mentoring"
import {
  createMentorStudentNote,
  deleteMentorStudentNote,
  updateMentorStudentNote,
} from "@/services/mentor-mentoring"
import type { MentorStudentNote } from "@/types/database"

const CATEGORY_FILTERS: Array<{ value: NoteTypeFilter; label: string }> = [
  { value: "all", label: "All notes" },
  ...NOTE_TYPE_OPTIONS,
]
const BOARD_PREVIEW_COUNT = 3

export function MentorMentoringHistory({
  notes,
  mentorId,
  studentId,
  organizationId,
  authorName,
  authorNames,
  canEdit = false,
  onChanged,
  sectionId = "mentoring-history",
  title = "Mentoring History",
  emptyDescription,
}: {
  notes: MentorStudentNote[]
  mentorId?: string
  studentId: string
  organizationId?: string | null
  authorName?: string
  authorNames?: Record<string, string>
  canEdit?: boolean
  onChanged?: () => void
  sectionId?: string
  title?: string
  emptyDescription?: string
}) {
  const [filter, setFilter] = useState<NoteTypeFilter>("all")
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<MentorStudentNote | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<MentorStudentNote | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)

  const visible = useMemo(
    () => sortNotesNewestFirst(filterNotesByType(notes, filter)),
    [filter, notes],
  )
  const shown = expanded ? visible : visible.slice(0, BOARD_PREVIEW_COUNT)

  async function handleSave(values: MentorNoteFormValues) {
    setSaving(true)
    setFormError(null)
    try {
      if (editing) {
        await updateMentorStudentNote(editing.id, values)
        setNotice("Mentoring note updated.")
      } else {
        if (!mentorId) {
          throw new Error("Mentoring notes require a mentor.")
        }
        if (organizationId === undefined) {
          throw new Error("Mentoring notes require an organization.")
        }
        await createMentorStudentNote({
          mentorId,
          studentId,
          organizationId,
          ...values,
        })
        setNotice("Mentoring note added.")
      }
      setFormOpen(false)
      setEditing(null)
      onChanged?.()
    } catch (caught) {
      setFormError(caught instanceof Error ? caught.message : "Unable to save the mentoring note.")
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!deleteTarget) {
      return
    }
    setDeleting(true)
    setActionError(null)
    try {
      await deleteMentorStudentNote(deleteTarget.id)
      setNotice("Mentoring note deleted.")
      setDeleteTarget(null)
      onChanged?.()
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : "Unable to delete the mentoring note.")
    } finally {
      setDeleting(false)
    }
  }

  return (
    <section id={sectionId} className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <h3 className="text-lg font-semibold">{title}</h3>
        <div className="flex flex-wrap items-end gap-3">
          <FilterSelect
            label="Category"
            value={filter}
            options={CATEGORY_FILTERS}
            onChange={(value) => {
              setFilter(value as NoteTypeFilter)
              setExpanded(false)
            }}
          />
          {canEdit ? (
            <Button
              type="button"
              onClick={() => {
                setEditing(null)
                setFormError(null)
                setFormOpen(true)
              }}
            >
              Add remark
            </Button>
          ) : null}
        </div>
      </div>
      {notice ? (
        <Alert>
          <AlertTitle>Saved</AlertTitle>
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}
      {actionError ? (
        <Alert variant="destructive">
          <AlertTitle>Unable to update notes</AlertTitle>
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      ) : null}
      {visible.length === 0 ? (
        <EmptyState
          title="No mentoring notes yet"
          description={
            notes.length === 0
              ? (emptyDescription ??
                "No mentoring notes yet. Add your first observation to start tracking this student's progress.")
              : "No notes match the current category filter."
          }
        />
      ) : (
        <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((note) => (
            <Card key={note.id} className="flex min-h-56 flex-col sm:aspect-square">
              <CardHeader className="gap-2">
                <CardTitle className="line-clamp-2">{note.title || noteTypeLabel(note.note_type)}</CardTitle>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">{noteTypeLabel(note.note_type)}</Badge>
                  <p className="text-xs text-muted-foreground">
                    {authorNames
                      ? formatUtcDateTime(note.created_at)
                      : `${formatUtcDateTime(note.created_at)} · ${authorName || "Unknown mentor"}`}
                  </p>
                </div>
              </CardHeader>
              <CardContent className="min-h-0 flex-1 overflow-y-auto">
                <p className="whitespace-pre-wrap text-sm">{note.content}</p>
                {authorNames ? (
                  <p className="mt-3 text-xs text-muted-foreground">
                    Given by: {authorNames[note.mentor_id] || "Unknown mentor"}
                  </p>
                ) : null}
              </CardContent>
              {canEdit ? (
                <CardFooter className="mt-auto flex gap-2 bg-transparent">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditing(note)
                      setFormError(null)
                      setFormOpen(true)
                    }}
                  >
                    Edit
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => setDeleteTarget(note)}>
                    Delete
                  </Button>
                </CardFooter>
              ) : null}
            </Card>
          ))}
        </div>
        {visible.length > BOARD_PREVIEW_COUNT ? (
          <Button type="button" variant="outline" onClick={() => setExpanded((current) => !current)}>
            {expanded ? "Show less" : "Expand"}
          </Button>
        ) : null}
        </div>
      )}
      <MentorNoteFormDialog
        open={formOpen}
        note={editing}
        submitting={saving}
        error={formError}
        onOpenChange={(open) => {
          setFormOpen(open)
          if (!open) {
            setEditing(null)
          }
        }}
        onSubmit={handleSave}
      />
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete mentoring note"
        description="This note will be removed from the mentoring history."
        confirmLabel="Delete note"
        submitting={deleting}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null)
          }
        }}
        onConfirm={handleDelete}
      />
    </section>
  )
}
