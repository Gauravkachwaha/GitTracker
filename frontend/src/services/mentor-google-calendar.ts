import { requireSupabase } from "@/lib/supabase"

async function readFunctionError(error: unknown, data: unknown): Promise<string> {
  if (data && typeof data === "object" && "error" in data && typeof data.error === "string") {
    return data.error
  }
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") {
    return error.message
  }
  return "Unable to reach Google Calendar."
}

export async function loadGoogleCalendarStatus(): Promise<{
  configured: boolean
  connected: boolean
  googleEmail: string | null
}> {
  const client = requireSupabase()
  const { data, error } = await client.functions.invoke("mentor-google-calendar", {
    body: { action: "status" },
  })
  if (error) {
    return { configured: false, connected: false, googleEmail: null }
  }
  return {
    configured: Boolean(data?.configured),
    connected: Boolean(data?.connected),
    googleEmail: typeof data?.google_email === "string" ? data.google_email : null,
  }
}

export async function startGoogleCalendarConnect(): Promise<string> {
  const client = requireSupabase()
  const { data, error } = await client.functions.invoke("mentor-google-calendar", {
    body: {
      action: "start",
      redirect_to: `${window.location.origin}/mentor/calendar`,
    },
  })
  if (error || typeof data?.url !== "string") {
    throw new Error(await readFunctionError(error, data))
  }
  return data.url
}

export async function disconnectGoogleCalendar(): Promise<void> {
  const client = requireSupabase()
  const { data, error } = await client.functions.invoke("mentor-google-calendar", {
    body: { action: "disconnect" },
  })
  if (error) {
    throw new Error(await readFunctionError(error, data))
  }
}

export async function syncMeetingToGoogle(meetingId: string): Promise<{
  synced: boolean
  meetingUrl: string | null
  error: string | null
}> {
  const client = requireSupabase()
  const { data, error } = await client.functions.invoke("mentor-google-calendar", {
    body: { action: "sync", meeting_id: meetingId },
  })
  if (error || data?.synced === false) {
    return {
      synced: false,
      meetingUrl: typeof data?.meeting_url === "string" ? data.meeting_url : null,
      error: await readFunctionError(error, data),
    }
  }
  return {
    synced: true,
    meetingUrl: typeof data?.meeting_url === "string" ? data.meeting_url : data?.meeting?.meeting_url ?? null,
    error: null,
  }
}

export async function cancelGoogleMeeting(meetingId: string): Promise<void> {
  const client = requireSupabase()
  await client.functions.invoke("mentor-google-calendar", {
    body: { action: "cancel_remote", meeting_id: meetingId },
  })
}
