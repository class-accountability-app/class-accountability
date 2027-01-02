// The task this browser handed over last, for 取り消す on the board (0077). Kept
// in memory only: the task leaves my list the moment it changes hands, so its
// own row can't offer the way back. Gone after 15 minutes, when the new owner
// has been told for certain (the notification goes out with the next run of
// the database's 15-minute job, and only if the task is still theirs).
export type HandedOver = { taskId: string; title: string; to: string | null; toName: string }

export const UNDO_MS = 15 * 60 * 1000

let last: HandedOver | null = null
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

function set(next: HandedOver | null) {
  clearTimeout(timer)
  last = next
  if (next) timer = setTimeout(() => set(null), UNDO_MS)
  for (const tell of listeners) tell()
}

export const rememberHandOver = (task: HandedOver) => set(task)
export const forgetHandOver = () => set(null)
export const lastHandOver = () => last
export function subscribeHandOver(tell: () => void): () => void {
  listeners.add(tell)
  return () => listeners.delete(tell)
}
