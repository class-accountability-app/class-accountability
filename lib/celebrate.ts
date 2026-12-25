// 目標に届きました (0054): when a task reaches its target it turns done on its
// own, and the student who got it there sees one short celebration. The
// celebration lives in the root layout (components/project/done-celebration),
// because the ＋記録 form disappears as soon as its task is done; the form, the
// editor and the board only send this event.
//
// A task finished while the app was closed (a Google sync, or an offline
// ＋記録 sent later) is celebrated the next time its owner opens the board
// (components/project/background-done-check). Which tasks this device has
// already celebrated is kept in localStorage, `sp-celebrated:<user id>`: a
// per-device convenience like `sp-board-seen`, never sent anywhere.

export const TASK_DONE_EVENT = 'sp:task-done'

// How many of the project's tasks are done, for the whole team.
export type TeamDone = { done: number; total: number }

// `more`: how many other tasks finished at the same time (shown as 「ほか○件」).
// `byHand`: its owner said it is done, so the card doesn't speak of a target.
export type TaskDoneDetail = { title: string; more?: number; byHand?: boolean; team?: TeamDone }

export function teamDone(statuses: readonly string[]): TeamDone {
  return { done: statuses.filter((s) => s === 'done').length, total: statuses.length }
}

// The team's bar on the card grows from before this task to after it, in
// shares of the whole. Nothing to show for a project of one task, or when the
// numbers can't include the task just finished.
export function teamBar(team: TeamDone | undefined): { from: number; to: number } | null {
  if (!team || team.total < 2 || team.done < 1 || team.done > team.total) return null
  return { from: (team.done - 1) / team.total, to: team.done / team.total }
}

export type DoneTask = { id: string; title: string }

const KEEP = 200
const storageKey = (userId: string) => `sp-celebrated:${userId}`

// Did this step cross the target? Only the crossing counts, so a task already
// over its target (or without one) never celebrates again.
export function reachedTarget(before: number, after: number, target: number | null): boolean {
  if (target === null || !(target > 0)) return false
  return before < target && after >= target
}

// A finish recent enough to celebrate on opening the board: within 14 days.
export const RECENT_FINISH_DAYS = 14
export function isRecentFinish(doneAt: string | null, now: Date): boolean {
  if (!doneAt) return false
  const t = Date.parse(doneAt)
  return Number.isFinite(t) && now.getTime() - t <= RECENT_FINISH_DAYS * 86_400_000
}

// Which of my finished tasks this device hasn't celebrated yet, newest first
// as given. The first time (nothing stored) celebrates nothing and only
// remembers what is already done, so the feature never opens with a burst.
// `remember` keeps the newest KEEP ids.
export function unseenFinishes(
  stored: readonly string[] | null,
  done: readonly DoneTask[]
): { celebrate: DoneTask[]; remember: string[] } {
  const ids = done.map((t) => t.id)
  if (stored === null) return { celebrate: [], remember: ids.slice(0, KEEP) }
  const seen = new Set(stored)
  const celebrate = done.filter((t) => !seen.has(t.id))
  const remember = [...celebrate.map((t) => t.id), ...stored.filter((id) => !celebrate.some((t) => t.id === id))]
  return { celebrate, remember: remember.slice(0, KEEP) }
}

// The ids this device has celebrated, or null on its first visit (or when
// storage can't be read: then nothing is celebrated from the background).
export function readCelebrated(userId: string): string[] | null {
  try {
    const raw = localStorage.getItem(storageKey(userId))
    if (raw === null) return null
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : null
  } catch {
    return null
  }
}

export function writeCelebrated(userId: string, ids: readonly string[]): void {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(ids.slice(0, KEEP)))
  } catch {
    // Private mode or full storage: the same task may celebrate once more.
  }
}

export function celebrateTaskDone(
  title: string,
  opts: { taskId?: string; userId?: string; more?: number; byHand?: boolean; team?: TeamDone } = {}
): void {
  if (typeof window === 'undefined') return
  // Remember it here too, so the board doesn't celebrate it again later. Only
  // added to a list that exists: on a device's first visit the board sets the
  // baseline (every done task, this one included) without celebrating, and a
  // one-item list here would make every older finish look new.
  if (opts.taskId && opts.userId) {
    const stored = readCelebrated(opts.userId)
    if (stored !== null && !stored.includes(opts.taskId)) writeCelebrated(opts.userId, [opts.taskId, ...stored])
  }
  window.dispatchEvent(
    new CustomEvent<TaskDoneDetail>(TASK_DONE_EVENT, {
      detail: { title, more: opts.more && opts.more > 0 ? opts.more : undefined, byHand: opts.byHand, team: opts.team },
    })
  )
}
