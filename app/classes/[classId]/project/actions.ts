'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { DB_CODES, toErrorKey, type ActionResult } from '@/lib/errors'
import { tokyoToday } from '@/lib/date'
import { checkTask, isTaskMetric, isTaskStatus, parseWholeAmount, type TaskProblem } from '@/lib/tasks'
import type { ErrorKey } from '@/lib/errors'
import { getLocale } from 'next-intl/server'
import { isProjectTemplateKey, templateTasks } from '@/lib/project-templates'
import { openLoads, shareOut } from '@/lib/team-balance'
import { checkStuckNote } from '@/lib/stuck'
import { teamDone, type TeamDone } from '@/lib/celebrate'
import { chooseProject } from './switch-actions'

// Group projects (0022). The database decides who may do what: any pod member
// starts the project and edits its tasks, only a task's owner logs on it. The
// checks here only turn the common mistakes into a clear message first.

const NOTE_MAX = 280
const CHECKIN_EVERY_DEFAULT = 4

const TASK_PROBLEM_ERRORS: Record<TaskProblem, ErrorKey> = {
  titleRequired: 'titleRequired',
  titleTooLong: 'titleTooLong',
  unitRequired: 'unitRequired',
  unitTooLong: 'unitTooLong',
  amountInvalid: 'targetAmountPositive',
  documentNeedsCharacters: 'generic',
}

function refresh(classId: string) {
  revalidatePath(`/classes/${classId}/project`)
  revalidatePath(`/classes/${classId}`)
}

export async function createProject(classId: string, formData: FormData): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'signedOut' }

  const title = formData.get('title')?.toString().trim() ?? ''
  const deadline = formData.get('deadline')?.toString().trim() || null
  const everyRaw = formData.get('checkin_every')?.toString().trim() || String(CHECKIN_EVERY_DEFAULT)

  if (!title) return { error: 'titleRequired' }
  if ([...title].length > 120) return { error: 'titleTooLong' }
  // The project starts today (Tokyo), so a deadline before today can't be met.
  if (deadline !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(deadline) || deadline < tokyoToday())) {
    return { error: 'deadlineInPast' }
  }
  const every = parseWholeAmount(everyRaw)
  if (every === null || every > 14) return { error: 'checkinEveryInvalid' }

  const { data: pod, error: podError } = await supabase
    .from('pairing_members')
    .select('pairing_id, pairings!inner(class_id, status)')
    .eq('user_id', user.id)
    .eq('pairings.class_id', classId)
    .eq('pairings.status', 'active')
    .limit(1)
    .maybeSingle()
  if (podError) return { error: toErrorKey('createProject.pod', podError) }
  if (!pod) return { error: 'projectNeedsPod' }

  const { data: project, error } = await supabase
    .from('projects')
    .insert({
      pairing_id: pod.pairing_id,
      title,
      deadline,
      checkin_every_days: every,
      created_by: user.id,
    })
    .select('id')
    .single()
  if (error) {
    // One active project per team: a teammate started it a moment ago.
    return { error: toErrorKey('createProject', error, { [DB_CODES.uniqueViolation]: 'projectExists' }) }
  }

  // A template's tasks, in the language of the person starting it. The
  // project exists either way; if the tasks fail, the team adds them by hand.
  const template = formData.get('template')?.toString()
  if (isProjectTemplateKey(template)) {
    const locale = (await getLocale()) === 'en' ? 'en' : 'ja'
    const rows = templateTasks(template, locale, deadline, tokyoToday())
    const { error: taskError } = await supabase
      .from('project_tasks')
      .insert(rows.map((r) => ({ ...r, project_id: project.id })))
    if (taskError) toErrorKey('createProject.template', taskError)
  }

  refresh(classId)
  return { error: null }
}

// 0033: any member marks the team's project finished. It stays as history and
// the team can start the next one, or reopen it.
export async function finishProject(classId: string, projectId: string): Promise<ActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('finish_project', { p_project: projectId })
  if (error) return { error: toErrorKey('finishProject', error) }
  refresh(classId)
  return { error: null }
}

// プロジェクトを再開する (0075): any member takes a finish back. The board shows
// it again, also when the team has started another one since.
export async function reopenProject(classId: string, projectId: string): Promise<ActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('reopen_project', { p_project: projectId })
  if (error) return { error: toErrorKey('reopenProject', error, { [DB_CODES.insufficientPrivilege]: 'notAllowed' }) }
  return chooseProject(classId, projectId)
}

// A project started without tasks: add one template's tasks in one go. Only
// while it has none, so a second tap can't double them.
export async function addTemplateTasks(classId: string, projectId: string, template: string): Promise<ActionResult> {
  if (!isProjectTemplateKey(template)) return { error: 'generic' }
  const supabase = await createClient()

  const [{ data: project, error: projectError }, { count, error: countError }] = await Promise.all([
    supabase.from('projects').select('id, deadline').eq('id', projectId).maybeSingle(),
    supabase.from('project_tasks').select('id', { count: 'exact', head: true }).eq('project_id', projectId),
  ])
  if (projectError || countError) return { error: toErrorKey('addTemplateTasks.read', projectError ?? countError) }
  if (!project) return { error: 'notAllowed' }
  if ((count ?? 0) > 0) {
    refresh(classId)
    return { error: null }
  }

  const locale = (await getLocale()) === 'en' ? 'en' : 'ja'
  const rows = templateTasks(template, locale, project.deadline, tokyoToday())
  const { error } = await supabase.from('project_tasks').insert(rows.map((r) => ({ ...r, project_id: project.id })))
  if (error) return { error: toErrorKey('addTemplateTasks', error, { [DB_CODES.insufficientPrivilege]: 'notAllowed' }) }

  refresh(classId)
  return { error: null }
}

// まとめ → 「このタスクで新しいプロジェクトを始める」 (feature batch 1): a new
// active project with the same title and check-in rhythm and the finished
// one's tasks, without owners, due dates, progress or status. Only while the
// team has no active project (0033 allows one at a time).
export async function copyProject(classId: string, fromProjectId: string): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'signedOut' }

  const { data: from } = await supabase
    .from('projects')
    .select('id, title, checkin_every_days, pairing_id, status')
    .eq('id', fromProjectId)
    .maybeSingle()
  if (!from || from.status !== 'done') return { error: 'notAllowed' }

  const { data: project, error } = await supabase
    .from('projects')
    .insert({ pairing_id: from.pairing_id, title: from.title, checkin_every_days: from.checkin_every_days, created_by: user.id })
    .select('id')
    .single()
  if (error) return { error: toErrorKey('copyProject', error, { [DB_CODES.uniqueViolation]: 'projectExists' }) }

  const { data: tasks } = await supabase
    .from('project_tasks')
    .select('title, metric, unit, target_amount, position')
    .eq('project_id', fromProjectId)
    .order('position')
  if (tasks && tasks.length > 0) {
    const { error: taskError } = await supabase.from('project_tasks').insert(tasks.map((x) => ({ ...x, project_id: project.id })))
    if (taskError) toErrorKey('copyProject.tasks', taskError)
  }

  refresh(classId)
  return { error: null }
}

export async function addTask(classId: string, projectId: string, formData: FormData): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'signedOut' }

  const metric = formData.get('metric')?.toString()
  if (!isTaskMetric(metric)) return { error: 'generic' }

  const goalRaw = formData.get('target_amount')?.toString().trim() ?? ''
  let targetAmount: number | null = null
  if (metric !== 'status' && goalRaw !== '') {
    targetAmount = parseWholeAmount(goalRaw)
    if (targetAmount === null) return { error: 'targetAmountPositive' }
  }

  // A characters task can be written in the app (0030); anything else is logged.
  const inputMode = metric === 'characters' && formData.get('input_mode')?.toString() === 'document' ? 'document' : 'manual'
  const checked = checkTask({
    title: formData.get('title')?.toString() ?? '',
    metric,
    unit: formData.get('unit')?.toString() ?? '',
    targetAmount,
    inputMode,
  })
  if (!checked.ok) return { error: TASK_PROBLEM_ERRORS[checked.problem] }

  const ownerId = formData.get('owner_id')?.toString() || null
  const due = formData.get('due')?.toString().trim() || null

  const { error } = await supabase.from('project_tasks').insert({
    project_id: projectId,
    title: checked.value.title,
    owner_id: ownerId,
    metric: checked.value.metric,
    unit: checked.value.unit,
    target_amount: checked.value.targetAmount,
    input_mode: checked.value.inputMode,
    due,
  })
  if (error) {
    return {
      error: toErrorKey('addTask', error, {
        [DB_CODES.taskOwnerNotInPod]: 'taskOwnerNotInPod',
        [DB_CODES.insufficientPrivilege]: 'notAllowed',
      }),
    }
  }

  refresh(classId)
  return { error: null }
}

// 担当する: take a task nobody owns. Only an unowned task changes hands here,
// so two people tapping at once can't take it from each other. A task someone
// else wrote in Study Pods becomes an ordinary one, with its count (0075).
export async function claimTask(classId: string, taskId: string): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'signedOut' }

  const { data, error } = await supabase
    .from('project_tasks')
    .update({ owner_id: user.id })
    .eq('id', taskId)
    .is('owner_id', null)
    .select('id')
  if (error) return { error: toErrorKey('claimTask', error, { [DB_CODES.taskOwnerNotInPod]: 'taskOwnerNotInPod' }) }
  if (!data || data.length === 0) return { error: 'taskTaken' }

  refresh(classId)
  return { error: null }
}

// 担当を変える (2026-11-12): hand one of my tasks to a teammate, or back to
// nobody. Only the current owner hands a task over; the database checks the
// new owner is in the team (SP009). A task written in Study Pods stays with
// its writer: the text is theirs alone (0030), so a new owner couldn't open it.
export async function handOverTask(classId: string, taskId: string, toUserId: string | null): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'signedOut' }

  const { data, error } = await supabase
    .from('project_tasks')
    .update({ owner_id: toUserId })
    .eq('id', taskId)
    .eq('owner_id', user.id)
    .eq('input_mode', 'manual')
    .select('id')
  if (error) {
    return {
      error: toErrorKey('handOverTask', error, {
        [DB_CODES.taskOwnerNotInPod]: 'taskOwnerNotInPod',
        [DB_CODES.insufficientPrivilege]: 'notAllowed',
      }),
    }
  }
  if (!data || data.length === 0) return { error: 'notAllowed' }

  refresh(classId)
  return { error: null }
}

// 取り消す after 担当を変える: the task I gave somebody comes back to me, while it
// is still with them and not done. The database keeps who gave it (0077).
export async function takeBackTask(classId: string, taskId: string): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'signedOut' }

  const { data, error } = await supabase
    .from('project_tasks')
    .update({ owner_id: user.id })
    .eq('id', taskId)
    .eq('given_by', user.id)
    .neq('status', 'done')
    .select('id')
  if (error) return { error: toErrorKey('takeBackTask', error, { [DB_CODES.insufficientPrivilege]: 'notAllowed' }) }
  if (data.length === 0) return { error: 'takeBackTooLate' }
  refresh(classId)
  return { error: null }
}

// 「困っています」 (0047): the owner of an open task says in one line what they
// are stuck on, or clears it (note null). The database refuses anyone else and
// stamps the time; a finished or handed-over task loses the flag by itself.
export async function setTaskStuck(classId: string, taskId: string, note: string | null): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'signedOut' }

  let value: string | null = null
  if (note !== null) {
    const checked = checkStuckNote(note)
    if (!checked.ok) return { error: checked.problem }
    value = checked.value
  }

  const { data, error } = await supabase
    .from('project_tasks')
    .update({ stuck_note: value })
    .eq('id', taskId)
    .eq('owner_id', user.id)
    .neq('status', 'done')
    .select('id')
  if (error) {
    return {
      error: toErrorKey('setTaskStuck', error, {
        [DB_CODES.insufficientPrivilege]: 'notAllowed',
        [DB_CODES.checkViolation]: 'stuckNoteTooLong',
      }),
    }
  }
  if (!data || data.length === 0) return { error: 'notAllowed' }

  refresh(classId)
  return { error: null }
}

// みんなに割りふる (2026-11-12): give every task nobody has taken to the team,
// evenly (shareOut in lib/team-balance.ts). A task someone claims in the
// meantime is left with them (the update only touches unowned tasks). Finished
// ones stay as they are: they are the work of someone who left the team, and
// the teacher would read them as the new owner's (2027-01-02).
export async function shareOutTasks(classId: string, projectId: string): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'signedOut' }

  const { data: project } = await supabase.from('projects').select('id, pairing_id').eq('id', projectId).eq('status', 'active').maybeSingle()
  if (!project) return { error: 'notAllowed' }
  const [{ data: members }, { data: tasks }] = await Promise.all([
    supabase.from('pairing_members').select('user_id, joined_at').eq('pairing_id', project.pairing_id).order('joined_at'),
    supabase.from('project_tasks').select('id, owner_id, status').eq('project_id', projectId).order('position').order('created_at'),
  ])
  const memberIds = (members ?? []).map((m) => m.user_id)
  if (!memberIds.includes(user.id)) return { error: 'notAllowed' }

  const all = tasks ?? []
  const plan = shareOut(
    all.filter((x) => x.owner_id === null && x.status !== 'done').map((x) => x.id),
    openLoads(memberIds, all)
  )
  for (const { taskId, ownerId } of plan) {
    const { error } = await supabase.from('project_tasks').update({ owner_id: ownerId }).eq('id', taskId).is('owner_id', null)
    if (error) {
      refresh(classId)
      return { error: toErrorKey('shareOutTasks', error, { [DB_CODES.taskOwnerNotInPod]: 'taskOwnerNotInPod' }) }
    }
  }

  refresh(classId)
  return { error: null }
}

// 「Study Pods で書く」 for one of my characters tasks (0030): the task is
// then counted from the text written in the app. The database refuses a task
// that already has progress logged (SP006).
export async function writeInApp(classId: string, taskId: string): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'signedOut' }

  const { data, error } = await supabase
    .from('project_tasks')
    .update({ input_mode: 'document' })
    .eq('id', taskId)
    .eq('owner_id', user.id)
    .eq('metric', 'characters')
    .select('id')
  if (error) return { error: toErrorKey('writeInApp', error, { [DB_CODES.documentModeLocked]: 'taskDocumentLocked' }) }
  if (!data || data.length === 0) return { error: 'generic' }

  refresh(classId)
  return { error: null }
}

// How many tasks of this task's project are done, or undefined when that can't
// be read: the celebration then leaves the team's bar out.
async function loadTeamDone(
  supabase: Awaited<ReturnType<typeof createClient>>,
  taskId: string
): Promise<TeamDone | undefined> {
  const { data: task } = await supabase.from('project_tasks').select('project_id').eq('id', taskId).maybeSingle<{ project_id: string }>()
  if (!task) return undefined
  const { data } = await supabase.from('project_tasks').select('status').eq('project_id', task.project_id)
  return data ? teamDone(data.map((r) => r.status as string)) : undefined
}

// `team` comes back when the task is now done, for the celebration.
export async function setTaskStatus(
  classId: string,
  taskId: string,
  status: string
): Promise<ActionResult & { team?: TeamDone }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'signedOut' }
  if (!isTaskStatus(status)) return { error: 'generic' }

  const { data, error } = await supabase.from('project_tasks').update({ status }).eq('id', taskId).select('id')
  if (error) return { error: toErrorKey('setTaskStatus', error) }
  if (!data || data.length === 0) return { error: 'taskNotFound' }

  const team = status === 'done' ? await loadTeamDone(supabase, taskId) : undefined
  refresh(classId)
  return { error: null, team }
}

// 記録する on one of my counted tasks. `clientId` comes from the form, so a
// second tap (or a retry after a dropped connection) saves the entry once:
// the unique (user_id, client_id) violation means it is already saved.
export async function logTaskProgress(
  classId: string,
  taskId: string,
  input: { amount: string; note: string; clientId: string }
): Promise<ActionResult & { reached?: boolean; team?: TeamDone }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'signedOut' }

  const value = parseWholeAmount(input.amount)
  if (value === null) return { error: 'logAmountInvalid' }
  const note = input.note.trim() || null
  if (note !== null && [...note].length > NOTE_MAX) return { error: 'tooLong' }

  // 0054 marks the task done in the database once its total reaches the
  // target. Reading the status before and after tells the form whether this
  // entry is the one that finished it (so it celebrates once, not on retries).
  const statusOf = async () =>
    (await supabase.from('project_tasks').select('status').eq('id', taskId).maybeSingle<{ status: string }>()).data
      ?.status ?? null
  const before = await statusOf()

  const { error } = await supabase.from('task_progress').insert({
    task_id: taskId,
    user_id: user.id,
    progress_value: value,
    note,
    client_id: input.clientId,
    source: 'manual',
  })
  if (error && error.code !== DB_CODES.uniqueViolation) {
    // RLS refuses an entry on a task that isn't mine any more: it was passed
    // on, deleted, or I am in another team now (then I can't read it either).
    const gone = error.code === DB_CODES.insufficientPrivilege && before === null
    return {
      error: toErrorKey('logTaskProgress', error, {
        [DB_CODES.insufficientPrivilege]: gone ? 'taskNotFound' : 'notOwnTask',
        [DB_CODES.dailyLimit]: 'progressDailyLimit',
      }),
    }
  }

  // The database starts and finishes the task (0054, 0073), for every source.
  const reached = !error && before !== null && before !== 'done' && (await statusOf()) === 'done'
  const team = reached ? await loadTeamDone(supabase, taskId) : undefined
  refresh(classId)
  return { error: null, reached, team }
}

// チェックインする: submit_checkin (0022) builds my snapshot in the database
// from my tasks, so the numbers can't be forged here; only the note is mine
// (and can be corrected later: updateCheckinNote, 0066).
export async function submitCheckin(classId: string, projectId: string, note: string): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'signedOut' }

  const clean = note.trim()
  if ([...clean].length > NOTE_MAX) return { error: 'tooLong' }

  const { error } = await supabase.rpc('submit_checkin', { p_project: projectId, p_note: clean || null })
  if (error) {
    return {
      error: toErrorKey('submitCheckin', error, {
        [DB_CODES.checkinAlready]: 'checkinAlready',
        [DB_CODES.insufficientPrivilege]: 'notAllowed',
      }),
    }
  }

  refresh(classId)
  revalidatePath(`/classes/${classId}/project/checkins`)
  return { error: null }
}
