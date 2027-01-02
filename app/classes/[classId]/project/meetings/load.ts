import type { createClient } from '@/lib/supabase/server'
import { formatClock, formatDateWithWeekday } from '@/lib/date'
import type { Locale } from '@/i18n/config'
import { timesToAnswer, type PollAnswer, type PollOption, type PollVote } from '@/lib/meeting-poll'

type Supabase = Awaited<ReturnType<typeof createClient>>

export type Poll = {
  id: string
  title: string
  durationMinutes: number
  voteBy: string | null
  status: 'open' | 'confirmed' | 'cancelled'
  chosenOptionId: string | null
  createdBy: string | null
  createdAt: string
  // When it was fixed or called off, and by whom (0076). Null while it is open,
  // and for the ones decided before that.
  decidedAt: string | null
  decidedBy: string | null
  options: PollOption[] // earliest first
  votes: PollVote[]
}

// A project's polls with their times and answers (RLS: the pod's only).
export async function loadPolls(supabase: Supabase, projectId: string, pollId?: string): Promise<Poll[]> {
  let query = supabase
    .from('meeting_polls')
    .select('id, title, duration_minutes, vote_by, status, chosen_option_id, created_by, created_at, decided_at, decided_by')
    .eq('project_id', projectId)
    .order('created_at', { ascending: false })
  if (pollId) query = query.eq('id', pollId)
  const { data: polls } = await query
  if (!polls || polls.length === 0) return []

  const ids = polls.map((p) => p.id)
  const { data: options } = await supabase
    .from('meeting_poll_options')
    .select('id, poll_id, starts_at')
    .in('poll_id', ids)
    .order('starts_at')
  const optionIds = (options ?? []).map((o) => o.id)
  const { data: votes } =
    optionIds.length > 0
      ? await supabase.from('meeting_poll_votes').select('option_id, user_id, answer').in('option_id', optionIds)
      : { data: [] as { option_id: string; user_id: string; answer: PollAnswer }[] }

  return polls.map((p) => {
    const mine = (options ?? []).filter((o) => o.poll_id === p.id)
    const mineIds = new Set(mine.map((o) => o.id))
    return {
      id: p.id,
      title: p.title,
      durationMinutes: p.duration_minutes,
      voteBy: p.vote_by,
      status: p.status,
      chosenOptionId: p.chosen_option_id,
      createdBy: p.created_by,
      createdAt: p.created_at,
      decidedAt: p.decided_at,
      decidedBy: p.decided_by,
      options: mine.map((o) => ({ id: o.id, startsAt: new Date(o.starts_at).toISOString() })),
      votes: (votes ?? [])
        .filter((v) => mineIds.has(v.option_id))
        .map((v) => ({ optionId: v.option_id, userId: v.user_id, answer: v.answer as PollAnswer })),
    }
  })
}

// A poll that waits for my answer, for Home: in any of my teams' projects that
// are going on, with at least one time still to come that I haven't answered.
export type PollAsk = { id: string; classId: string; title: string; voteBy: string | null; toAnswer: number }

// One trip, with the poll's times and my own answers in it, so Home doesn't
// wait for three. RLS: only polls of teams I am in.
export async function loadPollAsks(supabase: Supabase, userId: string, now: Date): Promise<PollAsk[]> {
  const { data } = await supabase
    .from('meeting_polls')
    .select(
      'id, title, vote_by, projects!inner(status, pairings!inner(class_id, status)), meeting_poll_options!meeting_poll_options_poll_id_fkey(id, starts_at, meeting_poll_votes(user_id))'
    )
    .eq('status', 'open')
    .eq('projects.status', 'active')
    .eq('projects.pairings.status', 'active')
    .eq('meeting_poll_options.meeting_poll_votes.user_id', userId)
    .order('created_at')
  const rows = (data ?? []) as unknown as {
    id: string
    title: string
    vote_by: string | null
    projects: { pairings: { class_id: string } }
    meeting_poll_options: { id: string; starts_at: string; meeting_poll_votes: { user_id: string }[] }[]
  }[]
  return rows
    .map((p) => ({
      id: p.id,
      classId: p.projects.pairings.class_id,
      title: p.title,
      voteBy: p.vote_by,
      toAnswer: timesToAnswer(
        p.meeting_poll_options.map((o) => ({ id: o.id, startsAt: o.starts_at })),
        p.meeting_poll_options.flatMap((o) => o.meeting_poll_votes.map((v) => ({ optionId: o.id, userId: v.user_id }))),
        userId,
        now
      ),
    }))
    .filter((p) => p.toAnswer > 0)
}

export function chosenStart(poll: Poll): string | null {
  return poll.options.find((o) => o.id === poll.chosenOptionId)?.startsAt ?? null
}

// Still ahead (or under way): confirmed and not yet over.
export function isUpcoming(poll: Poll, now: Date): boolean {
  const start = chosenStart(poll)
  return poll.status === 'confirmed' && start !== null && new Date(start).getTime() + poll.durationMinutes * 60_000 > now.getTime()
}

// Every meeting that has a time, held or not. Newest first.
export function fixedMeetings(polls: readonly Poll[]): Poll[] {
  return polls
    .filter((p) => p.status === 'confirmed' && chosenStart(p) !== null)
    .sort((a, b) => chosenStart(b)!.localeCompare(chosenStart(a)!))
}

// Held: fixed, and over by now. Newest first.
export function pastMeetings(polls: readonly Poll[], now: Date): Poll[] {
  return fixedMeetings(polls).filter((p) => !isUpcoming(p, now))
}

// What the team wrote down at these meetings (0038), by meeting.
export async function loadMeetingNotes(supabase: Supabase, polls: readonly Poll[]): Promise<Map<string, string>> {
  if (polls.length === 0) return new Map()
  const { data } = await supabase
    .from('meeting_notes')
    .select('poll_id, body')
    .in('poll_id', polls.map((p) => p.id))
  return new Map((data ?? []).filter((n) => n.body.trim() !== '').map((n) => [n.poll_id, n.body]))
}

// 10月8日（木）16:30 / Thu, Oct 8 4:30 PM
export function formatSlot(iso: string, locale: Locale): string {
  return `${formatDateWithWeekday(iso, locale)} ${formatClock(iso, locale)}`
}

// 10月8日（木）16:30–17:00
export function formatMeeting(iso: string, minutes: number, locale: Locale): string {
  const end = new Date(new Date(iso).getTime() + minutes * 60_000)
  return `${formatSlot(iso, locale)}–${formatClock(end, locale)}`
}
