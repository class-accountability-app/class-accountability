// send-nudge-push: sends Web Pushes. A new nudge (0018), and the pushes the
// database queues in push_events (0025: meeting reminders, stalled tasks;
// 0033: check-in day; 0034: a meeting poll not yet answered; 0037: a
// teacher's announcement; 0038: the weekly digest and the team-inactive alert;
// 0048: a task due tomorrow; 0052: a teammate started a meeting poll; 0076: a
// meeting was fixed or called off; 0077: it moved, a task was given to you, a
// teammate is stuck). Each morning's reminders go out as one push per person
// (_shared/morning.ts).
//
// Called only by our database (0018: the nudges trigger and pg_cron at
// 07:00 JST; 0025: pg_cron with {"events": true}), never by a browser.
// Deployed with verify_jwt = false: the only JWT the database could send is
// the public anon key, which proves nothing.
// Instead every call must be signed with the shared secret (Vault
// push_webhook_secret = Edge Function secret PUSH_WEBHOOK_SECRET); anything
// else gets a 401. See _shared/signature.ts.
//
// It logs only what failed and how: never an endpoint, key, secret or payload.
import webpush from 'npm:web-push@3.6.7'
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.110.2'
import { isQuietHours } from '../_shared/quiet-hours.ts'
import { morningPush, type MorningNews } from '../_shared/morning.ts'
import { announcementText, pollCreatedText, meetingCancelledText, meetingFixedText, meetingMovedText, meetingReminderText, pollVoteText, pushText, taskGivenText, taskStuckText, teamInactiveText } from '../_shared/push-text.ts'
import { inGroups } from '../_shared/in-groups.ts'
import { boardsPath, classPath, meetingPath, oneProject, projectPath } from '../_shared/push-path.ts'
import { verifySignature } from '../_shared/signature.ts'

const MAX_NUDGE_AGE_MS = 10 * 60 * 1000 // a live call is for a nudge just sent
const MAX_HELD_AGE_MS = 12 * 60 * 60 * 1000 // held overnight at most
const MAX_EVENT_AGE_MS = 12 * 60 * 60 * 1000 // a queued push older than this is dropped
const PUSH_TTL_SECONDS = 12 * 60 * 60
const PUSH_TIMEOUT_MS = 10_000 // a push service that doesn't answer
const AT_ONCE = 10 // people or queue rows worked on together
// Real bodies are under 60 bytes; anything bigger is refused before (and,
// if Content-Length lied, right after) it is read.
const MAX_BODY_BYTES = 1024
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const env = (name: string) => Deno.env.get(name) ?? ''

// The admin key Supabase gives every Edge Function. It never leaves Supabase.
function adminKey(): string {
  const keys = env('SUPABASE_SECRET_KEYS')
  if (keys) return JSON.parse(keys).default ?? ''
  return env('SUPABASE_SERVICE_ROLE_KEY')
}

const logFailure = (error: unknown) => console.error(`[send-nudge-push] one failed error=${(error as Error).name}`)

type Sender = { from_user_id: string }
// `project`: the one it is about, when the team may have several (0078).
type Payload = { title: string; body: string; kind?: string; path?: string; project?: string }

// Sends one notification to each of a student's devices. `make` builds it in
// the device's language. Dead subscriptions are removed. How many sends worked
// and failed goes to the health check (0068): two numbers, nothing else.
async function sendToUser(db: SupabaseClient, userId: string, topic: string, make: (locale: string) => Payload) {
  const { data: subs } = await db
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth, locale')
    .eq('user_id', userId)
  if (!subs?.length) return

  let sent = 0
  let failed = 0
  for (const sub of subs) {
    const payload = JSON.stringify(make(sub.locale))
    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        payload,
        { TTL: PUSH_TTL_SECONDS, urgency: 'normal', topic, timeout: PUSH_TIMEOUT_MS }
      )
      sent++
      await db.from('push_subscriptions').update({ last_used_at: new Date().toISOString() }).eq('id', sub.id)
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode
      if (status === 404 || status === 410) {
        // The browser dropped this subscription; so do we. Not a failure.
        await db.from('push_subscriptions').delete().eq('id', sub.id)
      } else {
        failed++
        console.error(`[send-nudge-push] send failed status=${status ?? 'none'} error=${(error as Error).name}`)
      }
    }
  }
  if (sent + failed === 0) return
  const { error } = await db.rpc('record_push_results', { p_sent: sent, p_failed: failed })
  // PGRST202: 0068 isn't applied yet. The pushes went out either way.
  if (error && error.code !== 'PGRST202') console.error(`[send-nudge-push] record failed code=${error.code ?? 'none'}`)
}

async function notify(db: SupabaseClient, toUserId: string, nudges: Sender[]) {
  let name: string | null = null
  if (nudges.length === 1) {
    const { data } = await db
      .from('profiles')
      .select('display_name')
      .eq('id', nudges[0].from_user_id)
      .maybeSingle()
    name = data?.display_name ?? null
  }

  // No path: the service worker opens /nudges.
  await sendToUser(db, toUserId, 'nudge', (locale) => pushText(locale, nudges.length, name))
}

type PushEvent = {
  id: string
  user_id: string
  ref_key: string
  kind: 'meeting_reminder' | 'task_stalled' | 'checkin_due' | 'poll_vote_due' | 'announcement' | 'weekly_digest' | 'team_inactive' | 'task_due_soon' | 'poll_created' | 'meeting_fixed' | 'meeting_cancelled' | 'meeting_moved' | 'task_given' | 'task_stuck'
  poll_id: string | null
  task_id: string | null
  project_id: string | null
  announcement_id: string | null
  class_id: string | null
  needs_checkin: boolean
}

// The class a project belongs to, for the page the push opens.
async function classOfProject(db: SupabaseClient, projectId: string): Promise<string | null> {
  const { data } = await db.from('projects').select('pairings(class_id)').eq('id', projectId).maybeSingle()
  return (data?.pairings as unknown as { class_id: string } | null)?.class_id ?? null
}

// Today in Tokyo as YYYY-MM-DD.
function tokyoToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo' }).format(new Date())
}

// The same rule as public.checkin_round_start (0022) and lib/checkin.ts.
function roundStart(start: string, every: number, today: string): string {
  const day = 86_400_000
  const elapsed = Math.max(0, Math.round((Date.parse(today) - Date.parse(start)) / day))
  return new Date(Date.parse(start) + Math.floor(elapsed / every) * every * day).toISOString().slice(0, 10)
}

async function nameOf(db: SupabaseClient, userId: string | null): Promise<string | null> {
  if (!userId) return null
  const { data } = await db.from('profiles').select('display_name').eq('id', userId).maybeSingle()
  return (data as { display_name: string | null } | null)?.display_name ?? null
}

// A task of a project that is still active, with its class. Null otherwise, and
// when it is done or belongs to somebody else by now.
async function openTaskOf(db: SupabaseClient, taskId: string, ownerId: string) {
  const { data: task } = await db
    .from('project_tasks')
    .select('id, title, owner_id, status, due, project_id, projects(status, pairings(class_id))')
    .eq('id', taskId)
    .maybeSingle()
  const project = task?.projects as unknown as { status: string; pairings: { class_id: string } | null } | null
  if (!task || task.owner_id !== ownerId || task.status === 'done' || project?.status !== 'active' || !project.pairings) return null
  return { id: task.id as string, title: task.title as string, due: task.due as string | null, classId: project.pairings.class_id, projectId: task.project_id as string }
}

type GivenTask = { id: string; title: string; classId: string; projectId: string }

// 0077: a task a teammate gave them. Taken back or handed on since: not a word.
function givenTask(db: SupabaseClient, event: PushEvent): Promise<GivenTask | null> {
  return event.task_id ? openTaskOf(db, event.task_id, event.user_id) : Promise.resolve(null)
}

// One of the morning's reminders, if it is still true.
async function morningNews(db: SupabaseClient, event: PushEvent): Promise<MorningNews | null> {
  if (event.kind === 'task_stalled' && event.task_id) {
    const task = await openTaskOf(db, event.task_id, event.user_id)
    return task && { kind: 'task_stalled', classId: task.classId, projectId: task.projectId, id: task.id, task: task.title }
  }
  if (event.kind === 'task_due_soon' && event.task_id) {
    // 0048: still due tomorrow (or today, if this was held overnight).
    const task = await openTaskOf(db, event.task_id, event.user_id)
    if (!task?.due) return null
    const daysLeft = Math.round((Date.parse(task.due) - Date.parse(tokyoToday())) / 86_400_000)
    return daysLeft < 0 || daysLeft > 1 ? null : { kind: 'task_due_soon', classId: task.classId, projectId: task.projectId, id: task.id, task: task.title }
  }
  if ((event.kind === 'checkin_due' || event.kind === 'weekly_digest') && event.project_id) {
    const { data: project } = await db
      .from('projects')
      // All columns: checkin_from came with 0078, and the function goes first.
      .select('*')
      .eq('id', event.project_id)
      .maybeSingle()
    if (!project || project.status !== 'active') return null
    if (event.kind === 'checkin_due') {
      // 0033: they still haven't shared this round.
      const { count } = await db
        .from('project_checkins')
        .select('id', { count: 'exact', head: true })
        .eq('project_id', project.id)
        .eq('user_id', event.user_id)
        .eq('round_start', roundStart(project.checkin_from ?? project.start_date, project.checkin_every_days, tokyoToday()))
      if ((count ?? 0) > 0) return null
    }
    const classId = await classOfProject(db, project.id)
    return classId ? { kind: event.kind, classId, projectId: project.id } : null
  }
  return null
}

type Later = { given: Map<string, GivenTask[]>; morning: Map<string, MorningNews[]> }

const put = <T>(people: Map<string, T[]>, userId: string, item: T) => people.set(userId, [...(people.get(userId) ?? []), item])

// One row of the queue: sent if it is still true, or kept for the pushes that
// put several rows together.
async function sendEvent(db: SupabaseClient, event: PushEvent, { given, morning }: Later) {
  if (event.kind === 'meeting_reminder' && event.poll_id) {
    const { data: poll } = await db
      .from('meeting_polls')
      .select('id, project_id, status, meeting_poll_options!meeting_polls_chosen_option_fk(starts_at)')
      .eq('id', event.poll_id)
      .maybeSingle()
    const chosen = poll?.meeting_poll_options as unknown as { starts_at: string } | null
    if (!poll || poll.status !== 'confirmed' || !chosen || Date.parse(chosen.starts_at) <= Date.now()) return
    const classId = await classOfProject(db, poll.project_id)
    if (!classId) return
    const startsAt = new Date(chosen.starts_at)
    await sendToUser(db, event.user_id, 'meeting', (locale) => ({
      ...meetingReminderText(locale, startsAt, event.needs_checkin),
      kind: 'meeting_reminder',
      path: meetingPath(classId, poll.id),
    }))
  } else if ((event.kind === 'meeting_fixed' || event.kind === 'meeting_cancelled' || event.kind === 'meeting_moved') && event.poll_id) {
    // 0076: told only while it is still true (fixed and called off within one
    // night is one push) and the time is still ahead. The chosen time leaves
    // the poll when it is called off, so the queue carries it.
    const cancelled = event.kind === 'meeting_cancelled'
    const queued = new Date(event.ref_key.split('@')[1] ?? '')
    const { data: poll } = await db
      .from('meeting_polls')
      .select('id, project_id, status, meeting_poll_options!meeting_polls_chosen_option_fk(starts_at)')
      .eq('id', event.poll_id)
      .maybeSingle()
    if (!poll || poll.status !== (cancelled ? 'cancelled' : 'confirmed')) return
    const chosen = poll.meeting_poll_options as unknown as { starts_at: string } | null
    // 0077: fixed and then moved before this went out: only the last time
    // counts (the queue has whole seconds, the poll may have more).
    if (!cancelled && Math.abs(Date.parse(chosen?.starts_at ?? '') - queued.getTime()) >= 1000) return
    if (!(queued.getTime() > Date.now())) return
    const classId = await classOfProject(db, poll.project_id)
    if (!classId) return
    const words = cancelled ? meetingCancelledText : event.kind === 'meeting_moved' ? meetingMovedText : meetingFixedText
    // A topic of its own: a phone that was off must not miss one meeting
    // because of news about another.
    await sendToUser(db, event.user_id, poll.id.replaceAll('-', ''), (locale) => ({
      ...words(locale, queued),
      kind: event.kind,
      path: meetingPath(classId, poll.id),
    }))
  } else if (event.kind === 'task_stuck' && event.task_id) {
    // 0077: still stuck, and both still in this team. Only who asks: the
    // note and the task stay on the board.
    const { data: task } = await db
      .from('project_tasks')
      .select('id, owner_id, stuck_note, project_id, projects(status, pairings(class_id, pairing_members(user_id)))')
      .eq('id', event.task_id)
      .maybeSingle()
    const project = task?.projects as unknown as { status: string; pairings: { class_id: string; pairing_members: { user_id: string }[] } | null } | null
    if (!task?.stuck_note || !task.owner_id || project?.status !== 'active' || !project.pairings) return
    if (!project.pairings.pairing_members.some((m) => m.user_id === event.user_id)) return
    const classId = project.pairings.class_id
    const name = await nameOf(db, task.owner_id)
    await sendToUser(db, event.user_id, 'stuck', (locale) => ({
      ...taskStuckText(locale, name),
      kind: 'task_stuck',
      path: projectPath(classId),
      project: task.project_id,
    }))
  } else if (event.kind === 'poll_created' && event.poll_id) {
    // 0052: a teammate started a poll. Still open, and this person hasn't
    // answered yet (they may have seen it on the board first).
    const { data: poll } = await db
      .from('meeting_polls')
      .select('id, project_id, created_by, status, meeting_poll_options!meeting_poll_options_poll_id_fkey(id)')
      .eq('id', event.poll_id)
      .maybeSingle()
    if (!poll || poll.status !== 'open') return
    const optionIds = ((poll.meeting_poll_options ?? []) as unknown as { id: string }[]).map((o) => o.id)
    if (optionIds.length === 0) return
    const { count } = await db
      .from('meeting_poll_votes')
      .select('option_id', { count: 'exact', head: true })
      .eq('user_id', event.user_id)
      .in('option_id', optionIds)
    if ((count ?? 0) > 0) return
    const classId = await classOfProject(db, poll.project_id)
    if (!classId) return
    const makerName = await nameOf(db, poll.created_by)
    await sendToUser(db, event.user_id, 'poll', (locale) => ({
      ...pollCreatedText(locale, makerName),
      kind: 'poll_created',
      path: meetingPath(classId, poll.id),
    }))
  } else if (event.kind === 'poll_vote_due' && event.poll_id) {
    // 0034: the poll is still open and they still haven't answered any time.
    const { data: poll } = await db
      .from('meeting_polls')
      .select('id, project_id, status, meeting_poll_options!meeting_poll_options_poll_id_fkey(id)')
      .eq('id', event.poll_id)
      .maybeSingle()
    if (!poll || poll.status !== 'open') return
    const optionIds = ((poll.meeting_poll_options ?? []) as unknown as { id: string }[]).map((o) => o.id)
    if (optionIds.length === 0) return
    const { count } = await db
      .from('meeting_poll_votes')
      .select('option_id', { count: 'exact', head: true })
      .eq('user_id', event.user_id)
      .in('option_id', optionIds)
    if ((count ?? 0) > 0) return
    const classId = await classOfProject(db, poll.project_id)
    if (!classId) return
    await sendToUser(db, event.user_id, 'poll', (locale) => ({
      ...pollVoteText(locale),
      kind: 'poll_vote_due',
      path: meetingPath(classId, poll.id),
    }))
  } else if (event.kind === 'announcement' && event.announcement_id) {
    // 0037: the announcement still exists; it opens the class's board.
    const { data: note } = await db
      .from('class_announcements')
      .select('id, class_id')
      .eq('id', event.announcement_id)
      .maybeSingle()
    if (!note) return
    await sendToUser(db, event.user_id, 'announcement', (locale) => ({
      ...announcementText(locale),
      kind: 'announcement',
      path: projectPath(note.class_id),
    }))
  } else if (event.kind === 'team_inactive' && event.class_id) {
    // 0038: still this class's organizer.
    const { count } = await db
      .from('class_memberships')
      .select('id', { count: 'exact', head: true })
      .eq('class_id', event.class_id)
      .eq('user_id', event.user_id)
      .eq('role', 'organizer')
    if ((count ?? 0) === 0) return
    const classId = event.class_id
    await sendToUser(db, event.user_id, 'inactive', (locale) => ({
      ...teamInactiveText(locale),
      kind: 'team_inactive',
      path: classPath(classId),
    }))
  } else if (event.kind === 'task_given' && event.task_id) {
    const task = await givenTask(db, event)
    if (task) put(given, event.user_id, task)
  } else {
    const item = await morningNews(db, event)
    if (item) put(morning, event.user_id, item)
  }
}

// 0025: claims every unsent push_events row (marking it sent first, so a
// crash means a missed push, never a repeated one), drops stale ones, and
// sends the rest if the situation still holds (the meeting is still on, the
// task still stalled and still theirs).
async function sendEvents(db: SupabaseClient) {
  const { data: claimed } = await db
    .from('push_events')
    .update({ sent_at: new Date().toISOString() })
    .is('sent_at', null)
    .gt('created_at', new Date(Date.now() - MAX_EVENT_AGE_MS).toISOString())
    // All columns: works before and after a migration adds one (0037's
    // announcement_id), so the function can be deployed first.
    .select('*')
  // Anything older was never sent in time: mark it so it is not looked at again.
  await db.from('push_events').update({ sent_at: new Date().toISOString() }).is('sent_at', null)

  const later: Later = { given: new Map(), morning: new Map() }
  await inGroups((claimed ?? []) as PushEvent[], AT_ONCE, (event) => sendEvent(db, event, later), logFailure)

  // 0077: one push per person for what was given to them since the last run.
  await inGroups([...later.given], AT_ONCE, async ([userId, tasks]) => {
    // Given, taken back and given again: one task.
    const mine = [...new Map(tasks.map((task) => [task.id, task])).values()]
    await sendToUser(db, userId, 'given', (locale) => ({
      ...taskGivenText(locale, mine.map((task) => task.title)),
      kind: 'task_given',
      path: boardsPath(mine.map((task) => task.classId)),
      project: oneProject(mine.map((task) => task.projectId)),
    }))
  }, logFailure)

  // 0077: and one for everything there is to say this morning.
  await inGroups([...later.morning], AT_ONCE, async ([userId, news]) => {
    const push = morningPush(news)
    if (push) await sendToUser(db, userId, 'morning', (locale) => ({ ...push.text(locale), kind: push.kind, path: push.path, project: push.project }))
  }, logFailure)
}

// 07:00 JST: one push per recipient for everything held overnight.
async function flushHeld(db: SupabaseClient) {
  const { data: held } = await db
    .from('push_held_nudges')
    .select('nudge_id, held_at, nudges(from_user_id, to_user_id)')
  if (!held?.length) return

  // Delete first: a crash part-way means a missed push, never a repeated one.
  await db
    .from('push_held_nudges')
    .delete()
    .in('nudge_id', held.map((h) => h.nudge_id))

  const byRecipient = new Map<string, Sender[]>()
  for (const h of held) {
    const nudge = h.nudges as unknown as { from_user_id: string; to_user_id: string } | null
    if (!nudge || Date.now() - Date.parse(h.held_at) > MAX_HELD_AGE_MS) continue
    byRecipient.set(nudge.to_user_id, [...(byRecipient.get(nudge.to_user_id) ?? []), nudge])
  }
  await inGroups([...byRecipient], AT_ONCE, ([toUserId, nudges]) => notify(db, toUserId, nudges), logFailure)
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 })

  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) {
    return new Response(null, { status: 413 })
  }

  // The signature covers the exact bytes, so read the body as text first.
  const raw = await req.text()
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
    return new Response(null, { status: 413 })
  }
  const signed = await verifySignature(
    env('PUSH_WEBHOOK_SECRET'),
    req.headers.get('x-push-timestamp'),
    req.headers.get('x-push-signature'),
    raw
  )
  if (!signed) return new Response(null, { status: 401 })

  const vapidPublic = env('VAPID_PUBLIC_KEY')
  const vapidPrivate = env('VAPID_PRIVATE_KEY')
  const vapidSubject = env('VAPID_SUBJECT')
  if (!vapidPublic || !vapidPrivate || !vapidSubject) {
    console.error('[send-nudge-push] VAPID secrets missing')
    return new Response(null, { status: 500 })
  }
  webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate)

  let body: { nudge_id?: unknown; flush?: unknown; events?: unknown }
  try {
    body = JSON.parse(raw)
  } catch {
    return new Response(null, { status: 400 })
  }

  const db = createClient(env('SUPABASE_URL'), adminKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  if (body.flush === true) {
    await flushHeld(db)
    await sendEvents(db)
    return new Response(null, { status: 204 })
  }

  // 0025's jobs: quiet hours leave the rows for the 07:00 flush.
  if (body.events === true) {
    if (!isQuietHours(new Date())) await sendEvents(db)
    return new Response(null, { status: 204 })
  }

  if (typeof body.nudge_id !== 'string' || !UUID.test(body.nudge_id)) {
    return new Response(null, { status: 400 })
  }

  const { data: nudge } = await db
    .from('nudges')
    .select('id, from_user_id, to_user_id, created_at')
    .eq('id', body.nudge_id)
    .maybeSingle()
  // Unknown or old: nothing to do (this also stops replays of old nudges).
  if (!nudge || Date.now() - Date.parse(nudge.created_at) > MAX_NUDGE_AGE_MS) {
    return new Response(null, { status: 204 })
  }

  if (isQuietHours(new Date())) {
    await db.from('push_held_nudges').upsert({ nudge_id: nudge.id }, { ignoreDuplicates: true })
  } else {
    await notify(db, nudge.to_user_id, [nudge])
  }
  return new Response(null, { status: 204 })
})
