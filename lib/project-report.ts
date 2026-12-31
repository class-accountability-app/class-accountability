// The organizer's end-of-project report (0061): how each task ended and the
// counts across the project. Pure, so the rules are tested. Days are Tokyo
// calendar days ('YYYY-MM-DD'), as everywhere else (lib/date.ts).
import type { TaskMetric, TaskStatus } from './tasks'

// organizer_project_report()'s answer (0061): the figures.
export type ProjectReport = {
  class_id: string
  class_name: string
  finished_at: string | null
  tasks: {
    title: string
    owner: string | null
    metric: TaskMetric
    unit: string | null
    target_amount: number | string | null
    status: TaskStatus
    due: string | null
    done_on: string | null
    total: number | string | null
  }[]
  members: { name: string; tasks_owned: number; tasks_done: number; checkins: number }[]
  checkins_total: number
  checkins_since: string
  meetings_held: { title: string; starts_at: string }[]
}

export type ReportTask = {
  finished: boolean // isTaskFinished() in lib/project-stats.ts
  due: string | null
  doneOn: string | null // the Tokyo day it was marked done (0044; null before then)
}

export type TaskOutcome = 'done' | 'doneLate' | 'overdue' | 'open'

// done      finished, on time or with no due date (or no record of the day)
// doneLate  finished after its due date
// overdue   not finished and its due date is before `asOf`
// open      not finished and not yet due on `asOf`
// `asOf` is the day the report describes: the day the project was finished,
// or today for a project still running. A task due on `asOf` is not late.
export function taskOutcome(task: ReportTask, asOf: string): TaskOutcome {
  if (task.finished) {
    return task.due !== null && task.doneOn !== null && task.doneOn > task.due ? 'doneLate' : 'done'
  }
  return task.due !== null && task.due < asOf ? 'overdue' : 'open'
}

export type ReportCounts = Record<TaskOutcome, number> & { total: number }

export function reportCounts(tasks: readonly ReportTask[], asOf: string): ReportCounts {
  const counts: ReportCounts = { total: tasks.length, done: 0, doneLate: 0, overdue: 0, open: 0 }
  for (const task of tasks) counts[taskOutcome(task, asOf)] += 1
  return counts
}
