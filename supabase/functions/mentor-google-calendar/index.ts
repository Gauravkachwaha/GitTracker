import { createClient } from "https://esm.sh/@supabase/supabase-js@2.120.1"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
}

const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/userinfo.email",
].join(" ")

type ActionBody = {
  action?: unknown
  redirect_to?: unknown
  meeting_id?: unknown
}

function jsonResponse(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  })
}

function readTrimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : ""
}

function allowedRedirect(redirectTo: string, origin: string | null): string | null {
  const fallback = origin ? `${origin.replace(/\/$/, "")}/mentor/calendar` : null
  const candidate = redirectTo || fallback
  if (!candidate) {
    return null
  }
  try {
    const url = new URL(candidate)
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null
    }
    if (origin) {
      const originUrl = new URL(origin)
      if (url.origin !== originUrl.origin) {
        return null
      }
    }
    return `${url.origin}/mentor/calendar`
  } catch {
    return null
  }
}

function googleConfigured(): boolean {
  return Boolean(Deno.env.get("GOOGLE_CLIENT_ID") && Deno.env.get("GOOGLE_CLIENT_SECRET"))
}

function callbackUrl(supabaseUrl: string): string {
  return `${supabaseUrl.replace(/\/$/, "")}/functions/v1/mentor-google-calendar`
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? ""
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? ""
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonResponse(500, { error: "Google Calendar is not configured." })
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const url = new URL(req.url)
  if (req.method === "GET" && url.searchParams.get("code") && url.searchParams.get("state")) {
    return handleOAuthCallback(url, admin, supabaseUrl)
  }

  if (req.method !== "POST") {
    return jsonResponse(405, { error: "Method not allowed." })
  }

  const authHeader = req.headers.get("Authorization")
  if (!authHeader) {
    return jsonResponse(401, { error: "Authentication required." })
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: userData, error: userError } = await userClient.auth.getUser()
  if (userError || !userData.user) {
    return jsonResponse(401, { error: "Authentication required." })
  }

  const { data: mentor, error: mentorError } = await userClient
    .from("mentors")
    .select("id, is_active")
    .eq("user_id", userData.user.id)
    .maybeSingle()
  if (mentorError || !mentor?.id || mentor.is_active !== true) {
    return jsonResponse(403, { error: "Only an active mentor can connect Google Calendar." })
  }

  let body: ActionBody = {}
  try {
    body = (await req.json()) as ActionBody
  } catch {
    return jsonResponse(400, { error: "Request body must be JSON." })
  }

  const action = readTrimmedString(body.action)
  if (action === "status") {
    const { data } = await admin
      .from("mentor_google_calendar_tokens")
      .select("google_email")
      .eq("mentor_id", mentor.id)
      .maybeSingle()
    return jsonResponse(200, {
      configured: googleConfigured(),
      connected: Boolean(data),
      google_email: data?.google_email ?? null,
    })
  }

  if (action === "start") {
    if (!googleConfigured()) {
      return jsonResponse(400, {
        error: "Google Calendar is not configured on the server.",
        configured: false,
      })
    }
    const redirectTo = allowedRedirect(readTrimmedString(body.redirect_to), req.headers.get("Origin"))
    if (!redirectTo) {
      return jsonResponse(400, { error: "Redirect URL is not allowed." })
    }
    const state = crypto.randomUUID()
    const { error: stateError } = await admin.from("mentor_google_oauth_states").insert({
      state: await sha256Hex(state),
      mentor_id: mentor.id,
      redirect_to: redirectTo,
      expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    })
    if (stateError) {
      return jsonResponse(500, { error: "Unable to start Google Calendar connection." })
    }
    const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth")
    authUrl.searchParams.set("client_id", Deno.env.get("GOOGLE_CLIENT_ID") ?? "")
    authUrl.searchParams.set("redirect_uri", callbackUrl(supabaseUrl))
    authUrl.searchParams.set("response_type", "code")
    authUrl.searchParams.set("scope", GOOGLE_SCOPES)
    authUrl.searchParams.set("access_type", "offline")
    authUrl.searchParams.set("prompt", "consent")
    authUrl.searchParams.set("state", state)
    return jsonResponse(200, { url: authUrl.toString(), configured: true })
  }

  if (action === "disconnect") {
    await admin.from("mentor_google_calendar_tokens").delete().eq("mentor_id", mentor.id)
    return jsonResponse(200, { connected: false })
  }

  if (action === "sync" || action === "cancel_remote") {
    const meetingId = readTrimmedString(body.meeting_id)
    if (!meetingId) {
      return jsonResponse(400, { error: "Meeting id is required." })
    }
    const { data: meeting, error: meetingError } = await userClient
      .from("mentor_meetings")
      .select("*")
      .eq("id", meetingId)
      .maybeSingle()
    if (meetingError || !meeting) {
      return jsonResponse(404, { error: "Meeting not found." })
    }

    const tokens = await loadTokens(admin, mentor.id)
    if (!tokens) {
      await userClient.rpc("record_mentor_meeting_google_sync", {
        p_meeting_id: meetingId,
        p_event_id: meeting.google_calendar_event_id,
        p_meeting_url: meeting.meeting_url,
        p_sync_status: meeting.meeting_url ? "manual" : "not_connected",
      })
      return jsonResponse(200, {
        synced: false,
        meeting_url: meeting.meeting_url,
        google_calendar_sync_status: meeting.meeting_url ? "manual" : "not_connected",
      })
    }

    try {
      const accessToken = await refreshAccessToken(admin, mentor.id, tokens)
      if (action === "cancel_remote" && meeting.google_calendar_event_id) {
        await googleRequest(
          `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(meeting.google_calendar_event_id)}`,
          accessToken,
          { method: "DELETE" },
        )
        const { data: updated } = await userClient.rpc("record_mentor_meeting_google_sync", {
          p_meeting_id: meetingId,
          p_event_id: meeting.google_calendar_event_id,
          p_meeting_url: meeting.meeting_url,
          p_sync_status: "synced",
        })
        return jsonResponse(200, { synced: true, meeting: updated })
      }

      const existingMeetUrl =
        typeof meeting.meeting_url === "string" && meeting.meeting_url.trim()
          ? meeting.meeting_url.trim()
          : null
      const eventBody = {
        summary: meeting.title,
        description: meeting.description ?? "",
        start: { dateTime: meeting.start_at, timeZone: meeting.timezone },
        end: { dateTime: meeting.end_at, timeZone: meeting.timezone },
        conferenceData:
          meeting.google_calendar_event_id || existingMeetUrl
            ? undefined
            : {
                createRequest: {
                  requestId: meeting.id,
                  conferenceSolutionKey: { type: "hangoutsMeet" },
                },
              },
      }

      const endpoint = meeting.google_calendar_event_id
        ? `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(meeting.google_calendar_event_id)}?conferenceDataVersion=1`
        : "https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1"
      const event = await googleRequest(endpoint, accessToken, {
        method: meeting.google_calendar_event_id ? "PATCH" : "POST",
        body: JSON.stringify(eventBody),
      })
      const meetUrl =
        existingMeetUrl ||
        event.hangoutLink ||
        event.conferenceData?.entryPoints?.find((entry: { entryPointType?: string; uri?: string }) => entry.entryPointType === "video")
          ?.uri ||
        meeting.meeting_url
      if (!event.id) {
        throw new Error("Google Calendar did not return an event id.")
      }
      const { data: updated, error: syncError } = await userClient.rpc("record_mentor_meeting_google_sync", {
        p_meeting_id: meetingId,
        p_event_id: event.id,
        p_meeting_url: meetUrl ?? null,
        p_sync_status: "synced",
      })
      if (syncError) {
        return jsonResponse(500, {
          error: "Google Calendar created the event, but GitTracker could not save the Meet link.",
          google_calendar_event_id: event.id,
          meeting_url: meetUrl ?? null,
        })
      }
      return jsonResponse(200, {
        synced: true,
        meeting: updated,
        meeting_url: meetUrl ?? null,
        google_calendar_event_id: event.id,
      })
    } catch (caught) {
      await userClient.rpc("record_mentor_meeting_google_sync", {
        p_meeting_id: meetingId,
        p_event_id: meeting.google_calendar_event_id,
        p_meeting_url: meeting.meeting_url,
        p_sync_status: "failed",
      })
      return jsonResponse(502, {
        error: caught instanceof Error ? caught.message : "Google Calendar request failed.",
        synced: false,
        google_calendar_sync_status: "failed",
      })
    }
  }

  return jsonResponse(400, { error: "Unknown action." })
})

async function handleOAuthCallback(
  url: URL,
  admin: ReturnType<typeof createClient>,
  supabaseUrl: string,
): Promise<Response> {
  const code = url.searchParams.get("code") ?? ""
  const state = url.searchParams.get("state") ?? ""
  const hashed = await sha256Hex(state)
  const { data: stored } = await admin
    .from("mentor_google_oauth_states")
    .select("mentor_id, redirect_to, expires_at")
    .eq("state", hashed)
    .maybeSingle()
  await admin.from("mentor_google_oauth_states").delete().eq("state", hashed)

  const redirectTo = stored?.redirect_to || "/mentor/calendar"
  if (!stored || new Date(stored.expires_at).getTime() < Date.now()) {
    return Response.redirect(`${redirectTo}?google=error`, 302)
  }
  if (!googleConfigured()) {
    return Response.redirect(`${redirectTo}?google=unconfigured`, 302)
  }

  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: Deno.env.get("GOOGLE_CLIENT_ID") ?? "",
        client_secret: Deno.env.get("GOOGLE_CLIENT_SECRET") ?? "",
        redirect_uri: callbackUrl(supabaseUrl),
        grant_type: "authorization_code",
      }),
    })
    const tokens = await tokenResponse.json()
    if (!tokenResponse.ok || !tokens.refresh_token) {
      return Response.redirect(`${redirectTo}?google=error`, 302)
    }
    let googleEmail: string | null = null
    if (tokens.access_token) {
      const profile = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
      })
      if (profile.ok) {
        const info = await profile.json()
        googleEmail = typeof info.email === "string" ? info.email : null
      }
    }
    await admin.from("mentor_google_calendar_tokens").upsert({
      mentor_id: stored.mentor_id,
      google_email: googleEmail,
      refresh_token: tokens.refresh_token,
      access_token: tokens.access_token ?? null,
      token_expires_at: tokens.expires_in
        ? new Date(Date.now() + Number(tokens.expires_in) * 1000).toISOString()
        : null,
      scopes: tokens.scope ?? GOOGLE_SCOPES,
    })
    return Response.redirect(`${redirectTo}?google=connected`, 302)
  } catch {
    return Response.redirect(`${redirectTo}?google=error`, 302)
  }
}

async function loadTokens(
  admin: ReturnType<typeof createClient>,
  mentorId: string,
): Promise<{ refresh_token: string; access_token: string | null; token_expires_at: string | null } | null> {
  const { data } = await admin
    .from("mentor_google_calendar_tokens")
    .select("refresh_token, access_token, token_expires_at")
    .eq("mentor_id", mentorId)
    .maybeSingle()
  return data ?? null
}

async function refreshAccessToken(
  admin: ReturnType<typeof createClient>,
  mentorId: string,
  tokens: { refresh_token: string; access_token: string | null; token_expires_at: string | null },
): Promise<string> {
  if (
    tokens.access_token &&
    tokens.token_expires_at &&
    new Date(tokens.token_expires_at).getTime() > Date.now() + 60_000
  ) {
    return tokens.access_token
  }
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: Deno.env.get("GOOGLE_CLIENT_ID") ?? "",
      client_secret: Deno.env.get("GOOGLE_CLIENT_SECRET") ?? "",
      refresh_token: tokens.refresh_token,
      grant_type: "refresh_token",
    }),
  })
  const payload = await response.json()
  if (!response.ok || !payload.access_token) {
    throw new Error("Google Calendar authorization expired. Reconnect Google Calendar.")
  }
  await admin
    .from("mentor_google_calendar_tokens")
    .update({
      access_token: payload.access_token,
      token_expires_at: payload.expires_in
        ? new Date(Date.now() + Number(payload.expires_in) * 1000).toISOString()
        : null,
    })
    .eq("mentor_id", mentorId)
  return payload.access_token as string
}

async function googleRequest(
  url: string,
  accessToken: string,
  init: { method: string; body?: string },
): Promise<Record<string, unknown> & { hangoutLink?: string; conferenceData?: { entryPoints?: Array<{ entryPointType?: string; uri?: string }> }; id?: string }> {
  const response = await fetch(url, {
    method: init.method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: init.body,
  })
  if (response.status === 204) {
    return {}
  }
  const payload = await response.json()
  if (!response.ok) {
    throw new Error(typeof payload.error?.message === "string" ? payload.error.message : "Google Calendar request failed.")
  }
  return payload
}
