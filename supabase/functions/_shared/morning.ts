// 0077: one push a morning. Everything the database found for one person (a
// check-in day, tasks due tomorrow, tasks that stand still, a new week) becomes
// one notification. One thing alone keeps the words it always had; a new week
// is told only when there is nothing else to say.
import { checkinDueText, dueSoonText, morningText, stalledTaskText, weeklyDigestText } from './push-text.ts'
import { boardsPath } from './push-path.ts'

export const STALL_DAYS = 3 // matches private.queue_stalled_tasks()

export type MorningNews =
  | { kind: 'task_due_soon' | 'task_stalled'; classId: string; id: string; task: string }
  | { kind: 'checkin_due' | 'weekly_digest'; classId: string }

export type MorningPush = {
  kind: 'morning' | MorningNews['kind']
  path: string
  text: (locale: string) => { title: string; body: string }
}

// Null when there is nothing to send.
export function morningPush(all: MorningNews[]): MorningPush | null {
  const urgent = all.filter((n) => n.kind !== 'weekly_digest')
  const news = urgent.length > 0 ? urgent : all
  if (news.length === 0) return null
  const path = boardsPath(news.map((n) => n.classId))
  const dueIds = new Set(news.flatMap((n) => (n.kind === 'task_due_soon' ? [n.id] : [])))
  const due = news.flatMap((n) => (n.kind === 'task_due_soon' ? [n.task] : []))
  // A task that is due tomorrow and stands still is told once, as due.
  const stalled = news.flatMap((n) => (n.kind === 'task_stalled' && !dueIds.has(n.id) ? [n.task] : []))
  const checkin = news.some((n) => n.kind === 'checkin_due')

  if (urgent.length === 0) return { kind: 'weekly_digest', path, text: weeklyDigestText }
  if (due.length + stalled.length === 0) return { kind: 'checkin_due', path, text: checkinDueText }
  if (!checkin && due.length === 1 && stalled.length === 0) {
    return { kind: 'task_due_soon', path, text: (locale) => dueSoonText(locale, due[0]) }
  }
  if (!checkin && due.length === 0 && stalled.length === 1) {
    return { kind: 'task_stalled', path, text: (locale) => stalledTaskText(locale, stalled[0], STALL_DAYS) }
  }
  return { kind: 'morning', path, text: (locale) => morningText(locale, { checkin, due: due.length, stalled: stalled.length }) }
}
