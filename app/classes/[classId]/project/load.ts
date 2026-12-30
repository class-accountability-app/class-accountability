import type { getTranslations } from 'next-intl/server'
import type { createClient } from '@/lib/supabase/server'
import { cookies } from 'next/headers'
import { CURRENT_PROJECT_COOKIE, parseCurrentProjects, pickCurrentProject, sortProjects } from '@/lib/current-project'
import { tidyTotal } from '@/lib/project-board'
import type { TaskMetric, TaskStatus } from '@/lib/tasks'

type Supabase = Awaited<ReturnType<typeof createClient>>
export type ProjectT = Awaited<ReturnType<typeof getTranslations<'project'>>>

export type ProjectRow = {
  id: string
  title: string
  start_date: string
  deadline: string | null
  checkin_every_days: number
  // Set when the teacher gave it to every team (0045).
  class_project_id: string | null
}

export type TaskRow = {
  id: string
  title: string
  owner_id: string | null
  metric: TaskMetric
  unit: string | null
  target_amount: number | string | null
  status: TaskStatus
  due: string | null
  input_mode: 'manual' | 'document'
}

// My active pod in this class, its active projects and its members, in join
// order. RLS lets pod members read all of it. A team can have several active
// projects (2026-11-13); `project` is the one this page shows: `wantProjectId`
// when a page is about one project's task or poll, otherwise the one chosen
// with the board's switcher (a cookie, lib/current-project.ts), otherwise the
// one due soonest. `projects` is all of them, in that order.
export async function loadMyPodProject(
  supabase: Supabase,
  classId: string,
  userId: string,
  unknownName: string,
  wantProjectId?: string | null
) {
  // One trip: my team with its active projects and its members.
  const [{ data }, jar] = await Promise.all([
    supabase
      .from('pairing_members')
      .select(
        'pairing_id, pairings!inner(class_id, status, projects(id, title, start_date, deadline, checkin_every_days, class_project_id, created_at), pairing_members(user_id, joined_at, profiles(display_name)))'
      )
      .eq('user_id', userId)
      .eq('pairings.class_id', classId)
      .eq('pairings.status', 'active')
      .eq('pairings.projects.status', 'active')
      .order('joined_at', { referencedTable: 'pairings.pairing_members' })
      .limit(1)
      .maybeSingle(),
    cookies(),
  ])
  const myPod = data as unknown as {
    pairing_id: string
    pairings: {
      projects: (ProjectRow & { created_at: string })[]
      pairing_members: { user_id: string; joined_at: string; profiles: { display_name: string } | null }[]
    }
  } | null
  if (!myPod) return null
  const projects = sortProjects(myPod.pairings.projects)
  const chosen = wantProjectId ?? parseCurrentProjects(jar.get(CURRENT_PROJECT_COOKIE)?.value).get(classId)
  const project: ProjectRow | null = pickCurrentProject(projects, chosen)

  const members = myPod.pairings.pairing_members.map((m) => ({
    id: m.user_id,
    name: m.profiles?.display_name ?? unknownName,
  }))
  return { podId: myPod.pairing_id, project, projects: projects as ProjectRow[], members }
}

// Live totals for the whole pod (0027, project first): project_task_totals()
// returns each task's sum to any pod member, never the entries or their
// notes. If that function isn't there (an older database), fall back to my
// own tasks only and say so, so teammates' numbers come from check-ins.
// Only that fallback needs the tasks, so they can still be on their way.
export async function loadLiveTotals(
  supabase: Supabase,
  projectId: string,
  tasks: readonly TaskRow[] | PromiseLike<readonly TaskRow[]>,
  userId: string,
): Promise<{ totals: Map<string, number>; teamLive: boolean }> {
  const { data, error } = await supabase.rpc('project_task_totals', { p_project: projectId })
  if (error) return { totals: await loadMyLiveTotals(supabase, await tasks, userId), teamLive: false }
  const totals = new Map<string, number>()
  for (const r of (data ?? []) as { task_id: string; total: number | string }[]) totals.set(r.task_id, tidyTotal(Number(r.total)))
  return { totals, teamLive: true }
}

// Live totals for my own counted tasks. RLS returns only entries I logged or
// on tasks I own, so nothing here can be a teammate's running number.
export async function loadMyLiveTotals(supabase: Supabase, tasks: readonly TaskRow[], userId: string) {
  const ids = tasks.filter((x) => x.owner_id === userId && x.metric !== 'status').map((x) => x.id)
  const totals = new Map<string, number>()
  if (ids.length === 0) return totals
  const { data } = await supabase.from('task_progress').select('task_id, progress_value').in('task_id', ids)
  for (const e of data ?? []) totals.set(e.task_id, tidyTotal((totals.get(e.task_id) ?? 0) + Number(e.progress_value)))
  return totals
}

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
