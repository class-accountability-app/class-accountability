// 「{project}」は完了しました on Home (2027-01-02): one member finishes the
// project for everyone, and the others used to find only 「プロジェクトを
// 始めましょう」 there. Shown for a week, until わかりました; not on the device
// that finished it. What was read stays in this device's localStorage, like
// the other notices: a time per project, so a project that was reopened and
// finished again is told again.

export const FINISHED_NOTICE_DAYS = 7

const key = (projectId: string) => `sp-notice-finished-${projectId}`

export function finishedSince(now: Date): string {
  return new Date(now.getTime() - FINISHED_NOTICE_DAYS * 24 * 60 * 60 * 1000).toISOString()
}

export function markFinishSeen(projectId: string, now: number = Date.now()): void {
  try {
    localStorage.setItem(key(projectId), String(now))
  } catch {
    // Private mode: the notice shows again next time.
  }
}

export function finishSeen(projectId: string, finishedAt: string): boolean {
  try {
    return Number(localStorage.getItem(key(projectId))) >= Date.parse(finishedAt)
  } catch {
    return false
  }
}
