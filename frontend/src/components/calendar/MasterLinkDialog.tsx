import { useState } from "react"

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
import { Label } from "@/components/ui/label"

export function MasterLinkDialog({
  open,
  meetingUrl,
  saving,
  error,
  onOpenChange,
  onSubmit,
}: {
  open: boolean
  meetingUrl: string
  saving: boolean
  error?: string | null
  onOpenChange: (open: boolean) => void
  onSubmit: (meetingUrl: string) => Promise<void>
}) {
  const [value, setValue] = useState(meetingUrl)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{meetingUrl ? "Master link" : "Create master link"}</DialogTitle>
          <DialogDescription>
            This Meet link is used for your meetings by default. You can still change the link on an individual meeting.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            void onSubmit(value)
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="master-meeting-url">Google Meet link</Label>
            <Input
              id="master-meeting-url"
              value={value}
              placeholder="https://meet.google.com/..."
              onChange={(event) => setValue(event.target.value)}
            />
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save master link"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
