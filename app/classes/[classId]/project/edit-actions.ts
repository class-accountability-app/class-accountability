'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { DB_CODES, toErrorKey, type ActionResult, type ErrorKey } from '@/lib/errors'
import { tokyoToday } from '@/lib/date'
import { editedFields } from '@/lib/edit-form'
import {
  checkTask,
  parseDueDay,
  parseWholeAmount,
  statusAfterCorrection,
  type TaskInputMode,
  type TaskMetric,
  type TaskProblem,
  type TaskStatus,
} from '@/lib/tasks'
import { visibleText } from '@/lib/visible-text'

// Fixing and removing what is already there (0063): a task's name, goal and
// due day, a progress entry, the project itself. Who may do it is decided by
// the database's policies; when one refuses, no row changes, and these actions
// turn that into a message.

const NOTE_MAX = 280

const TASK_PROBLEM_ERRORS: Record<TaskProblem, ErrorKey> = {
  titleRequired: 'titleRequired',
  titleTooLong: 'titleTooLong',
  unitRequired: 'unitRequired',
  unitTooLong: 'unitTooLong',
  amountInvalid: 'targetAmountPositive',
  documentNeedsCharacters: 'generic',
}

type Supabase = Awaited<ReturnType<typeof createClient>>

type TaskNow = {
  id: string
  project_id: string
  metric: TaskMetric
  input_mode: TaskInputMode
  title: string
  unit: string | null
  target_amount: number | string | null
  due: string | null
  status: TaskStatus
}

function refresh(classId: string) {
  revalidatePath(`/classes/${classId}/project`, 'layout')
  revalidatePath(`/classes/${classId}`)
}

async function readTask(supabase: Supabase, taskId: string): Promise<TaskNow | null> {
  const { data } = await supabase
    .from('project_tasks')
    .select('id, project_id, metric, input_mode, title, unit, target_amount, due, status')
    .eq('id', taskId)
    .maybeSingle<TaskNow>()
  return data
}

// The task's live total, the number the whole team sees (0027), or null when
// it can't be read.
async function totalOf(supabase: Supabase, task: TaskNow): Promise<number | null> {
  const { data, error } = await supabase.rpc('project_task_totals', { p_project: task.project_id })
  if (error) return null
  const row = ((data ?? []) as { task_id: string; total: number | string }[]).find((r) => r.task_id === task.id)
  return row ? Number(row.total) : 0
}

const targetOf = (task: TaskNow) => (task.target_amount === null ? null : Number(task.target_amount))

export type CorrectionResult = ActionResult & { status?: TaskStatus }

// After an entry changed by `delta`: finish or reopen its task when that
// crossed the goal. The entry is saved either way.
async function settleStatus(supabase: Supabase, task: TaskNow, delta: number): Promise<TaskStatus | undefined> {
  const total = await totalOf(supabase, task)
  if (total === null) return undefined
  const target = targetOf(task)
  const next = statusAfterCorrection(task.status, { total: total - delta, target }, { total, target })
  if (next === task.status) return undefined
  const { error } = await supabase.from('project_tasks').update({ status: next }).eq('id', task.id).eq('status', task.status)
  if (error) {
    toErrorKey('settleStatus', error)
    return undefined
  }
  return next
}

// The name, unit, goal and due day of a task, each only if it was changed on
// this page (lib/edit-form.ts). How it is measured stays: its numbers so far
// only mean something in that measure.
export async function updateTask(classId: string, taskId: string, formData: FormData): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'signedOut' }

  const task = await readTask(supabase, taskId)
  if (!task) return { error: 'taskNotFound' }

  const { values, changed } = editedFields(formData, {
    title: task.title,
    unit: task.unit ?? '',
    target_amount: String(targetOf(task) ?? ''),
    due: task.due ?? '',
  })
  const goalRaw = values.target_amount.trim()
  let targetAmount: number | null = null
  if (task.metric !== 'status' && goalRaw !== '') {
    targetAmount = parseWholeAmount(goalRaw)
    if (targetAmount === null) return { error: 'targetAmountPositive' }
  }
  const checked = checkTask({
    title: values.title,
    metric: task.metric,
    unit: values.unit,
    targetAmount,
    inputMode: task.input_mode,
  })
  if (!checked.ok) return { error: TASK_PROBLEM_ERRORS[checked.problem] }
  const due = parseDueDay(values.due)
  if (due === undefined) return { error: 'dueInvalid' }

  // A moved goal can finish or reopen the task, like a corrected entry.
  let status = task.status
  if (checked.value.targetAmount !== targetOf(task)) {
    const total = await totalOf(supabase, task)
    if (total !== null) {
      status = statusAfterCorrection(
        task.status,
        { total, target: targetOf(task) },
        { total, target: checked.value.targetAmount }
      )
    }
  }

  const change = {
    ...(changed.has('title') && { title: checked.value.title }),
    ...(changed.has('unit') && { unit: checked.value.unit }),
    ...(changed.has('target_amount') && { target_amount: checked.value.targetAmount }),
    ...(changed.has('due') && { due }),
    ...(status !== task.status && { status }),
  }
  if (Object.keys(change).length === 0) return { error: null }

  const { data, error } = await supabase.from('project_tasks').update(change).eq('id', taskId).select('id')
  if (error) return { error: toErrorKey('updateTask', error) }
  if (!data || data.length === 0) return { error: 'taskNotFound' }

  refresh(classId)
  return { error: null }
}

// Mine or nobody's, and never one holding someone else's text. Everything on
// it goes too: its entries, its text, its link to a Google file (not the file).
export async function deleteTask(classId: string, taskId: string): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'signedOut' }

  const { data, error } = await supabase.from('project_tasks').delete().eq('id', taskId).select('id')
  if (error) return { error: toErrorKey('deleteTask', error) }
  if (!data || data.length === 0) {
    return { error: (await readTask(supabase, taskId)) ? 'taskNotDeletable' : 'taskNotFound' }
  }

  refresh(classId)
  return { error: null }
}

// The amount and memo of one of my own ＋記録 entries.
export async function updateProgress(
  classId: string,
  entryId: string,
  input: { amount: string; note: string }
): Promise<CorrectionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'signedOut' }

  const value = parseWholeAmount(input.amount)
  if (value === null) return { error: 'logAmountInvalid' }
  const note = input.note.trim() || null
  if (note !== null && [...note].length > NOTE_MAX) return { error: 'tooLong' }

  const { data: entry } = await supabase
    .from('task_progress')
    .select('id, task_id, progress_value')
    .eq('id', entryId)
    .eq('user_id', user.id)
    .maybeSingle<{ id: string; task_id: string; progress_value: number | string }>()
  const task = entry && (await readTask(supabase, entry.task_id))
  if (!entry || !task) return { error: 'entryNotFound' }

  const { data, error } = await supabase
    .from('task_progress')
    .update({ progress_value: value, note })
    .eq('id', entryId)
    .select('id')
  if (error) return { error: toErrorKey('updateProgress', error, { [DB_CODES.checkViolation]: 'logAmountInvalid' }) }
  if (!data || data.length === 0) return { error: 'entryLocked' }

  const status = await settleStatus(supabase, task, value - Number(entry.progress_value))
  refresh(classId)
  return { error: null, status }
}

export async function deleteProgress(classId: string, entryId: string): Promise<CorrectionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'signedOut' }

  const { data: entry } = await supabase
    .from('task_progress')
    .select('id, task_id, progress_value')
    .eq('id', entryId)
    .eq('user_id', user.id)
    .maybeSingle<{ id: string; task_id: string; progress_value: number | string }>()
  const task = entry && (await readTask(supabase, entry.task_id))
  if (!entry || !task) return { error: 'entryNotFound' }

  const { data, error } = await supabase.from('task_progress').delete().eq('id', entryId).select('id')
  if (error) return { error: toErrorKey('deleteProgress', error) }
  if (!data || data.length === 0) return { error: 'entryLocked' }

  const status = await settleStatus(supabase, task, -Number(entry.progress_value))
  refresh(classId)
  return { error: null, status }
}

// The project's name, deadline and check-in rhythm, each only if it was
// changed on this page (lib/edit-form.ts). The start day never changes. With
// another rhythm the running round goes on from its own first day: the
// database keeps that in checkin_from (0078).
export async function updateProject(classId: string, projectId: string, formData: FormData): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'signedOut' }

  const { data: project } = await supabase
    .from('projects')
    .select('id, title, deadline, checkin_every_days, status')
    .eq('id', projectId)
    .maybeSingle<{ id: string; title: string; deadline: string | null; checkin_every_days: number; status: string }>()
  if (!project) return { error: 'notAllowed' }
  if (project.status !== 'active') return { error: 'projectFinished' }

  const { values, changed } = editedFields(formData, {
    title: project.title,
    deadline: project.deadline ?? '',
    checkin_every: String(project.checkin_every_days),
  })
  const title = visibleText(values.title)
  if (!title) return { error: 'titleRequired' }
  if ([...title].length > 120) return { error: 'titleTooLong' }
  // A deadline that has passed may stay as it is; a new one is today or later.
  const deadline = parseDueDay(values.deadline)
  if (deadline === undefined) return { error: 'deadlineInvalid' }
  if (deadline !== null && deadline !== project.deadline && deadline < tokyoToday()) return { error: 'deadlineInPast' }
  const every = parseWholeAmount(values.checkin_every)
  if (every === null || every > 14) return { error: 'checkinEveryInvalid' }

  const change = {
    ...(changed.has('title') && { title }),
    ...(changed.has('deadline') && { deadline }),
    ...(changed.has('checkin_every') && { checkin_every_days: every }),
  }
  if (Object.keys(change).length === 0) return { error: null }

  const { data, error } = await supabase.from('projects').update(change).eq('id', projectId).select('id')
  if (error) return { error: toErrorKey('updateProject', error) }
  if (!data || data.length === 0) return { error: 'projectFinished' }

  refresh(classId)
  return { error: null }
}

// Only the deadline, from the 「締め切りを過ぎました」 card: a new day, today or
// later. Taking the deadline away stays on the edit page.
export async function moveDeadline(classId: string, projectId: string, day: string): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'signedOut' }

  const deadline = parseDueDay(day)
  if (deadline === undefined) return { error: 'deadlineInvalid' }
  if (!deadline || deadline < tokyoToday()) return { error: 'deadlineInPast' }

  // No row changes when a teammate has just finished the project (0063).
  const { data, error } = await supabase.from('projects').update({ deadline }).eq('id', projectId).select('id')
  if (error) return { error: toErrorKey('moveDeadline', error) }
  if (!data || data.length === 0) return { error: 'projectFinished' }

  refresh(classId)
  return { error: null }
}

// Only a project I started, and only while nobody else has work in it.
export async function deleteProject(classId: string, projectId: string): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'signedOut' }

  const { data, error } = await supabase.from('projects').delete().eq('id', projectId).select('id')
  if (error) return { error: toErrorKey('deleteProject', error) }
  if (!data || data.length === 0) return { error: 'projectNotDeletable' }

  refresh(classId)
  return { error: null }
}

// The note on my own check-in (0066). The database lets only its writer change
// it, only the words, and only for this round and the one before.
export async function updateCheckinNote(classId: string, checkinId: string, note: string): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'signedOut' }

  const clean = note.trim()
  if ([...clean].length > NOTE_MAX) return { error: 'tooLong' }

  const { error } = await supabase.rpc('update_checkin_note', { p_checkin: checkinId, p_note: clean })
  if (error) {
    return {
      error: toErrorKey('updateCheckinNote', error, {
        [DB_CODES.insufficientPrivilege]: 'checkinNoteLocked',
        [DB_CODES.checkViolation]: 'tooLong',
      }),
    }
  }
  refresh(classId)
  revalidatePath(`/classes/${classId}/project/checkins`)
  return { error: null }
}
