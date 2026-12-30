import { tokyoDaysAgo } from '@/lib/date'

// A teacher's announcement stays above my tasks for this many days. After
// that it moves below them, so an old one doesn't push them off the screen.
export const NEWS_DAYS = 7

export function announcementsFirst(rows: readonly { created_at: string }[], now: Date = new Date()): boolean {
  return rows.some((a) => tokyoDaysAgo(a.created_at, now) <= NEWS_DAYS)
}
