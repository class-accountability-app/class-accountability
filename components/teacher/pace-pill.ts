import type { TeamPace } from '@/lib/team-summary'

// Colour = meaning (2026-11-06): olive on track, Hudson with an outline for
// behind; the word says it too.
export const PACE_PILL: Record<TeamPace, string> = {
  onTrack: 'bg-tint-olive text-ink',
  behind: 'bg-tint-hudson text-ink shadow-[inset_0_0_0_1.5px_var(--ink)]',
  notStarted: 'bg-surface text-status-stale shadow-[inset_0_0_0_1px_var(--color-border)]',
}
