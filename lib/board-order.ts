import { tokyoDaysAgo } from '@/lib/date'

// Tasks finished before today go under one line at the end of their card
// (2027-01-01), so what is still to do stays near the top. One finished today
// stays in its place: the person sees the tick, and can take it back.
// `doneAt` has every task of the project; null for one finished before 0044.
export function splitFinished<T extends { id: string; status: string }>(
  tasks: readonly T[],
  doneAt: ReadonlyMap<string, string | null>,
  now: Date = new Date()
): { current: T[]; finished: T[] } {
  const old = (task: T) => {
    if (task.status !== 'done' || !doneAt.has(task.id)) return false
    const at = doneAt.get(task.id) ?? null
    return at === null || tokyoDaysAgo(at, now) > 0
  }
  return { current: tasks.filter((x) => !old(x)), finished: tasks.filter(old) }
}

// A teacher's announcement stays above my tasks for this many days. After
// that it moves below them, so an old one doesn't push them off the screen.
export const NEWS_DAYS = 7

export function announcementsFirst(rows: readonly { created_at: string }[], now: Date = new Date()): boolean {
  return rows.some((a) => tokyoDaysAgo(a.created_at, now) <= NEWS_DAYS)
}

// The nearest due day first, so what is late or due soon is on top
// (2027-01-02). Tasks without one come after, and the same day keeps the order
// it had. Due days are YYYY-MM-DD, so they sort as text.
export function byDue<T extends { due: string | null }>(tasks: readonly T[]): T[] {
  return [...tasks].sort((a, b) => (a.due === b.due ? 0 : a.due === null ? 1 : b.due === null ? -1 : a.due < b.due ? -1 : 1))
}

// Where finished tasks aren't folded (Home, a check-in), they come last:
// theirs are the oldest due days.
export function openFirst<T extends { due: string | null; status: string }>(tasks: readonly T[]): T[] {
  return byDue(tasks).sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done'))
}
