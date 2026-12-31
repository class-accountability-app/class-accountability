import type { useTranslations } from 'next-intl'
import type { TaskMetric, TaskStatus } from './tasks'

// How a task's status and numbers are shown. Its own file, without anything of
// the server, so the public demo can draw the same rows in the browser.

export type ProjectT = ReturnType<typeof useTranslations<'project'>>

// The status pill of a task the viewer can't change (a teammate's, or in a
// check-in): the mockup's .pill.todo / .doing / .done.
export const STATUS_PILL_CLASS: Record<TaskStatus, string> = {
  todo: 'bg-surface text-status-stale shadow-[inset_0_0_0_1px_var(--color-border)]',
  doing: 'bg-surface text-status-active shadow-[inset_0_0_0_1px_var(--color-status-active)]',
  done: 'bg-status-active text-white',
}

// 「1,600 / 2,400字」「6 / 10枚」, or null for a status task or no number.
export function taskValueText(
  t: ProjectT,
  number: Intl.NumberFormat,
  task: { metric: TaskMetric; unit: string | null; targetAmount: number | null },
  total: number | null,
): string | null {
  if (task.metric === 'status' || total === null) return null
  const shown = number.format(total)
  if (task.metric === 'characters') {
    return task.targetAmount === null
      ? t('valueCharsNoGoal', { total: shown })
      : t('valueChars', { total: shown, target: number.format(task.targetAmount) })
  }
  return task.targetAmount === null
    ? t('valueCountNoGoal', { total: shown, unit: task.unit ?? '' })
    : t('valueCount', { total: shown, target: number.format(task.targetAmount), unit: task.unit ?? '' })
}
