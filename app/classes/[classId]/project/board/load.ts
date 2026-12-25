import type { createClient } from '@/lib/supabase/server'
import type { NudgeItem } from '@/components/nudges/nudge-list'
import type { TeamLink } from '@/components/project/team-links'
import type { AwayRow, PresenceRow } from '@/components/team/team-table'
import { loadAnnouncements } from '@/components/class-announcements'
import type { Dependency, Milestone } from '@/lib/planning'
import { loadLiveTotals, type TaskRow } from '../load'
import { loadPolls } from '../meetings/load'
import type { SourceRow } from './types'

type Supabase = Awaited<ReturnType<typeof createClient>>

// Everything the board reads about one project, in three steps instead of
// one query after another: each step is a trip to the database, and a phone
// waits for all of them. A query waits only for the ids it needs:
//   1. what needs only the class, team or project
//   2. what needs the task ids (or the poll ids, inside loadPolls)
//   3. the last Google check of my linked tasks (or the poll votes)
// load.test.ts counts the steps. RLS decides what each query returns, as
// before; a `null` means the query failed (a database before that migration)
// and the board leaves that card out.
export async function loadBoard(
  supabase: Supabase,
  { classId, podId, projectId, userId }: { classId: string; podId: string; projectId: string; userId: string }
) {
  // `.then` sends each query now; the ones below wait only for these rows.
  const tasksRead = supabase
    .from('project_tasks')
    .select('id, title, owner_id, metric, unit, target_amount, status, due, input_mode')
    .eq('project_id', projectId)
    .order('position')
    .order('created_at')
    .then(({ data }) => (data as TaskRow[] | null) ?? [])

  // Google links (0023): what each task is counted from. A teammate's link
  // carries no numbers; my own linked tasks get their last read time.
  const readSources = async () => {
    const tasks = await tasksRead
    if (tasks.length === 0) return { sources: new Map<string, SourceRow>(), lastChecked: new Map<string, string | null>() }
    const { data } = await supabase
      .from('task_sources')
      .select('task_id, kind, file_id, label, state')
      .in('task_id', tasks.map((x) => x.id))
    const sources = new Map(((data as SourceRow[] | null) ?? []).map((r) => [r.task_id, r]))
    const myLinked = tasks.filter((x) => x.owner_id === userId && sources.has(x.id))
    const lastChecked = new Map(
      await Promise.all(
        myLinked.map(async (x) => {
          const { data: sync } = await supabase
            .rpc('my_task_sync_status', { p_task: x.id })
            .maybeSingle<{ last_checked_at: string | null }>()
          return [x.id, sync?.last_checked_at ?? null] as const
        })
      )
    )
    return { sources, lastChecked }
  }

  // 0038: task order (errors before it: null).
  const readDeps = async (): Promise<Dependency[] | null> => {
    const tasks = await tasksRead
    if (tasks.length === 0) return []
    const { data } = await supabase.from('task_dependencies').select('task_id, depends_on').in('task_id', tasks.map((x) => x.id))
    return data as Dependency[] | null
  }

  const [
    tasks,
    { sources, lastChecked },
    deps,
    { totals: liveTotals, teamLive },
    polls,
    { data: checkinRows },
    { data: hasGoogle },
    { data: nudgeRows },
    { data: presenceRows },
    { data: awayRows },
    { data: myPresence },
    { data: milestoneRows },
    { data: linkRows },
    { data: activityTasks },
    { data: projectMeta },
    { data: stuckRows },
    announcements,
  ] = await Promise.all([
    tasksRead,
    readSources(),
    readDeps(),
    loadLiveTotals(supabase, projectId, tasksRead, userId),
    loadPolls(supabase, projectId),
    supabase.from('project_checkins').select('user_id, round_start, created_at, snapshot').eq('project_id', projectId),
    supabase.rpc('has_google_connection'),
    // 声かけ in this team that I sent or received (RLS shows nothing else).
    supabase
      .from('nudges')
      .select('id, from_user_id, to_user_id, content, created_at')
      .eq('pairing_id', podId)
      .or(`from_user_id.eq.${userId},to_user_id.eq.${userId}`)
      .order('created_at', { ascending: false })
      .limit(20),
    // チームのようす (0035). Before that migration this errors: no table then.
    supabase.rpc('team_presence', { p_pod: podId }),
    // 0049: お休み (errors before that migration: nobody shows as away).
    supabase.rpc('team_away', { p_pod: podId }),
    // Whether my own green dot is shown (設定 → オンライン表示); no row yet = on.
    supabase.from('member_presence').select('share_online').eq('user_id', userId).maybeSingle(),
    // 0038: the teacher's milestones (errors before it).
    supabase.from('class_milestones').select('id, title, due, target_percent').eq('class_id', classId),
    // 0043: チームのリンク (errors before that migration: the card is hidden).
    supabase.from('project_links').select('id, title, url, added_by, created_at').eq('project_id', projectId).order('created_at'),
    // 0044: 前回から変わったこと needs when tasks were made and finished.
    supabase.from('project_tasks').select('id, title, owner_id, created_at, done_at').eq('project_id', projectId),
    supabase.from('projects').select('created_at').eq('id', projectId).maybeSingle(),
    // 0047: 「困っています」 (errors before that migration: no flags then).
    supabase.from('project_tasks').select('id, stuck_note').eq('project_id', projectId).not('stuck_note', 'is', null),
    loadAnnouncements(supabase, classId),
  ])

  return {
    tasks,
    sources,
    lastChecked,
    deps,
    liveTotals,
    teamLive,
    polls,
    checkinRows: checkinRows ?? [],
    hasGoogle: hasGoogle === true,
    nudges: (nudgeRows as NudgeItem[] | null) ?? [],
    presenceRows: presenceRows as PresenceRow[] | null,
    awayRows: (awayRows as AwayRow[] | null) ?? [],
    shareOnline: (myPresence?.share_online ?? true) as boolean,
    milestones: (milestoneRows as Milestone[] | null) ?? [],
    linkRows: linkRows as (TeamLink & { added_by: string | null; created_at: string })[] | null,
    activityTasks,
    projectCreatedAt: (projectMeta?.created_at ?? null) as string | null,
    stuckNotes: new Map(((stuckRows ?? []) as { id: string; stuck_note: string }[]).map((r) => [r.id, r.stuck_note])),
    announcements,
  }
}
