import { addDaysYmd, daysBetweenYmd, tokyoToday } from '@/lib/date'

// Check-in rounds. A project has a day they count from (`checkin_from`: its
// first day, or the first day of the round that was running when the team
// changed the rhythm, 0078) and a cadence (every N days, default 4). Round 1 is
// the N days from that day, round 2 the next N, and so on, counted in Tokyo
// calendar days. Each member checks in once per round. roundStartFor() is the
// twin of the database's checkin_round_start(); its tests use the same cases as
// supabase/tests/rls_group_projects.sql, so the two can't drift apart.

// The first day of the round that contains `today` ('YYYY-MM-DD'). Before the
// start date the round is the start date itself.
export function roundStartFor(start: string, everyDays: number, today: string): string {
  const elapsed = Math.max(daysBetweenYmd(start, today), 0)
  return addDaysYmd(start, Math.floor(elapsed / everyDays) * everyDays)
}

export type CheckinStatus = {
  roundStart: string // first day of the current round
  dueOn: string // last day of the current round: check in by then
  daysUntilDue: number // 0 on the due day itself
  submitted: boolean // this member has already checked in this round
  nextRoundStart: string
  // The day to put on a card: this round's last one, and once I have shared,
  // the next round's.
  nextDueOn: string
}

// Where one member stands in the current round. `submittedRounds` are the
// `round_start` dates of that member's check-ins.
export function checkinStatus(
  start: string,
  everyDays: number,
  submittedRounds: readonly string[],
  now: Date,
): CheckinStatus {
  const today = tokyoToday(now)
  const roundStart = roundStartFor(start, everyDays, today)
  const nextRoundStart = addDaysYmd(roundStart, everyDays)
  const dueOn = addDaysYmd(nextRoundStart, -1)
  const submitted = submittedRounds.includes(roundStart)
  // Before the start date the round hasn't begun: nothing to submit yet.
  return {
    roundStart,
    dueOn,
    daysUntilDue: daysBetweenYmd(today, dueOn),
    submitted,
    nextRoundStart,
    nextDueOn: submitted ? addDaysYmd(dueOn, everyDays) : dueOn,
  }
}

// Members who haven't checked in for the round yet. `checkins` can hold every
// member's rows for any round; only the given round counts.
export function missingCheckins(
  memberIds: readonly string[],
  checkins: readonly { userId: string; roundStart: string }[],
  roundStart: string,
): string[] {
  const done = new Set(checkins.filter((c) => c.roundStart === roundStart).map((c) => c.userId))
  return memberIds.filter((id) => !done.has(id))
}

// Who could have shared by the last day of a round: somebody who joined the
// team after it was never asked, so the list doesn't name them as missing.
export function askedBy(members: readonly { id: string; joinedAt: string }[], lastDay: string): string[] {
  return members.filter((m) => tokyoToday(new Date(m.joinedAt)) <= lastDay).map((m) => m.id)
}

// The last round that has ended (the one whose check-ins the feed shows
// first), or null while the first round is still running.
export function previousRoundStart(start: string, everyDays: number, now: Date): string | null {
  const current = roundStartFor(start, everyDays, tokyoToday(now))
  return daysBetweenYmd(start, current) > 0 ? addDaysYmd(current, -everyDays) : null
}

// The rounds the feed can show, newest first: every one somebody shared in,
// with the running one and the one before always there. From the stored dates,
// not counted back from today: the team can change how often it checks in.
export function feedRounds(start: string, everyDays: number, stored: readonly string[], now: Date): string[] {
  const current = roundStartFor(start, everyDays, tokyoToday(now))
  const previous = previousRoundStart(start, everyDays, now)
  return [...new Set([current, ...(previous ? [previous] : []), ...stored])].filter((r) => r <= current).sort().reverse()
}

// The last day of one of those rounds. An older one may have been shorter than
// `everyDays` is now: it ended, at the latest, the day before the next began.
export function roundLastDay(rounds: readonly string[], round: string, everyDays: number): string {
  const last = addDaysYmd(round, everyDays - 1)
  const next = rounds[rounds.indexOf(round) - 1]
  if (!next) return last
  const before = addDaysYmd(next, -1)
  return before < last ? before : last
}
