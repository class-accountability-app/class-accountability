import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import type { Locale } from '@/i18n/config'
import { createPageClient } from '@/lib/supabase/server'
import { formatDate, formatDateWithWeekday, formatTimeAgo, tokyoDaysUntil, tokyoToday } from '@/lib/date'
import { deadlinePassed, isOverdue, isTaskFinished, projectPercent } from '@/lib/project-stats'
import { latestCheckins, visibleTotal, type CheckinRow } from '@/lib/project-board'
import { openFirst } from '@/lib/board-order'
import { checkinStatus } from '@/lib/checkin'
import { ProgressBar } from '@/components/progress-bar'
import { ClassAnnouncements, loadAnnouncements } from '@/components/class-announcements'
import { primaryButtonClass, projectPillClass, projectPillOpenClass, secondaryButtonClass, smallButtonClass } from '@/components/buttons'
import { STATUS_PILL_CLASS, loadLiveTotals, loadMyPodProject, loadStuck, pillDue, taskValueText, type TaskRow } from '@/app/classes/[classId]/project/load'
import { chosenStart, formatMeeting, isUpcoming, loadPolls } from '@/app/classes/[classId]/project/meetings/load'
import { WriteInAppButton } from '@/app/classes/[classId]/project/task-controls'
import { OpenSourceButton } from '@/components/project/open-source-button'
import { StuckCard } from '@/components/project/stuck-card'
import { ProjectSwitcher } from '@/components/project/project-switcher'
import { DeadlinePassedCard } from '@/components/project/deadline-passed-card'
import { TeamStatus } from '@/components/team/team-status'
import type { AwayRow, PresenceRow } from '@/lib/team-status'
import type { SourceKind } from '@/lib/google-links'

type SourceRow = { task_id: string; kind: SourceKind; file_id: string; label: string | null; state: 'ok' | 'lost_access' }

// Home for a student whose team has a project (2026-11-06, replacing the
// redirect to the board): what is mine to do, at a glance, with the board one
// tap away. The same numbers as the board: live totals where the team shares
// them (0027), else check-in numbers for teammates (lib/project-board.ts).
// Logging stays on the board, so there is one place to record progress.
export async function ProjectHome({
  classId,
  className,
  userId,
  others,
  locale,
}: {
  classId: string
  className: string
  userId: string
  // My other classes with a project, one each: the one its board opens.
  others: { classId: string; className: string; title: string; deadline: string | null }[]
  locale: Locale
}) {
  const supabase = await createPageClient()
  const [t, tProject, tCommon] = await Promise.all([
    getTranslations('home'),
    getTranslations('project'),
    getTranslations('common'),
  ])
  const pod = await loadMyPodProject(supabase, classId, userId, tCommon('unknownPerson'))
  if (!pod?.project) return null
  const { project, members } = pod

  // `.then` sends the query now, so what needs the tasks waits only for them
  // (as in the board's loadBoard).
  const tasksRead = supabase
    .from('project_tasks')
    .select('id, title, owner_id, metric, unit, target_amount, status, due, input_mode, given_by, given_at')
    .eq('project_id', project.id)
    .order('position')
    .order('created_at')
    .then(({ data }) => (data as (TaskRow & { given_by: string | null; given_at: string | null })[] | null) ?? [])
  // Which of my tasks count from Google (no numbers here, 0023).
  const readSources = async () => {
    const ids = (await tasksRead).map((x) => x.id)
    if (ids.length === 0) return []
    const { data } = await supabase.from('task_sources').select('task_id, kind, file_id, label, state').in('task_id', ids)
    return (data as SourceRow[] | null) ?? []
  }

  const [tasks, { totals: liveTotals, teamLive }, sourceRows, { data: checkinRows }, polls, { data: nudgeRows }, { data: presenceRows }, { data: awayRows }, { data: myPresence }, stuck, announcements] = await Promise.all([
    tasksRead,
    loadLiveTotals(supabase, project.id, tasksRead, userId),
    readSources(),
    supabase.from('project_checkins').select('user_id, round_start, created_at, snapshot').eq('project_id', project.id),
    loadPolls(supabase, project.id),
    // 声かけ sent to me in this team (RLS shows only mine).
    supabase
      .from('nudges')
      .select('id, from_user_id, created_at')
      .eq('pairing_id', pod.podId)
      .eq('to_user_id', userId)
      .order('created_at', { ascending: false })
      .limit(3),
    // チームのいま: presence (0035), お休み (0049) and my own オンライン表示.
    // Each errors before its migration; the strip is then left out or simpler.
    supabase.rpc('team_presence', { p_pod: pod.podId }),
    supabase.rpc('team_away', { p_pod: pod.podId }),
    supabase.from('member_presence').select('share_online').eq('user_id', userId).maybeSingle(),
    loadStuck(supabase, pod.podId),
    loadAnnouncements(supabase, classId),
  ])
  const sourceOf = new Map(sourceRows.map((r) => [r.task_id, r]))
  const linked = new Set(sourceOf.keys())
  const latest = latestCheckins(
    (checkinRows ?? []).map(
      (r): CheckinRow => ({ userId: r.user_id, roundStart: r.round_start, createdAt: r.created_at, snapshot: r.snapshot })
    )
  )
  const now = new Date()
  const boardTasks = tasks.map((x) => {
    const shown = visibleTotal({ id: x.id, ownerId: x.owner_id, metric: x.metric }, userId, liveTotals, latest, teamLive)
    return {
      id: x.id,
      ownerId: x.owner_id,
      metric: x.metric,
      targetAmount: x.target_amount === null ? null : Number(x.target_amount),
      status: x.status,
      total: shown.total ?? 0,
      shownTotal: shown.total,
      due: x.due,
      title: x.title,
      unit: x.unit,
      inputMode: x.input_mode,
      // Who gave it to me, for the first three days (0077).
      givenBy: x.given_by && x.given_at && now.getTime() - new Date(x.given_at).getTime() < 3 * 24 * 60 * 60 * 1000 ? x.given_by : null,
    }
  })
  const number = new Intl.NumberFormat(locale)
  const percent = projectPercent(boardTasks)
  const mine = openFirst(boardTasks.filter((x) => x.ownerId === userId))
  // To take: not the finished work of someone who left.
  const unassigned = boardTasks.filter((x) => x.ownerId === null && x.status !== 'done').length
  const myRounds = (checkinRows ?? []).filter((r) => r.user_id === userId).map((r) => r.round_start)
  const round = checkinStatus(project.checkin_from, project.checkin_every_days, myRounds, now)
  const nextMeeting = polls
    .filter((p) => isUpcoming(p, now))
    .sort((a, b) => (chosenStart(a) ?? '').localeCompare(chosenStart(b) ?? ''))[0]
  const nameOf = new Map(members.map((m) => [m.id, m.name]))
  const board = `/classes/${classId}/project`

  let dueLine = tProject('noDeadline')
  if (project.deadline) {
    const left = tokyoDaysUntil(project.deadline, now)
    const date = tProject('due', { date: formatDate(project.deadline, locale) })
    dueLine = `${date} · ${left > 0 ? tProject('daysLeft', { count: left }) : left === 0 ? tProject('dueToday') : tProject('overdue')}`
  }

  // As on the board: the card asks what now, and no check-in until then.
  const late = deadlinePassed(project.deadline, now)

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-5 gap-y-3 px-0.5">
        <div className="min-w-0">
          <p className="font-meta text-[13px] leading-7 text-muted">{t('projectKicker', { className })}</p>
          <h2 className="font-heading text-2xl leading-tight font-bold text-ink [overflow-wrap:anywhere]">{project.title}</h2>
          <p className="font-meta text-[13px] leading-7 text-muted">{dueLine}</p>
        </div>
        <Link href={board} className={secondaryButtonClass}>
          {t('openBoard')}
        </Link>
      </div>

      <ProjectSwitcher
        classId={classId}
        currentId={project.id}
        projects={pod.projects.map((p) => ({
          id: p.id,
          title: p.title,
          due: pillDue(tProject, p.deadline, locale, now),
        }))}
      />

      {others.length > 0 && (
        <nav aria-label={t('otherProjects')} className="flex flex-col gap-1.5">
          <p className="px-0.5 font-meta text-xs leading-6 font-bold tracking-[0.04em] text-accent-text">{t('otherProjects')}</p>
          <ul className="flex flex-wrap gap-2">
            {others.map((p) => (
              <li key={p.classId} className="min-w-0">
                <Link href={`/classes/${p.classId}/project`} className={`${projectPillClass} ${projectPillOpenClass}`}>
                  <span>{p.title}</span>
                  <span className="font-meta text-xs font-normal text-muted">
                    {[p.className, pillDue(tProject, p.deadline, locale, now)].filter(Boolean).join(' · ')}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      {late && project.deadline && (
        <DeadlinePassedCard
          key={project.id}
          classId={classId}
          projectId={project.id}
          deadline={formatDate(project.deadline, locale)}
          today={tokyoToday(now)}
          openTasks={boardTasks.filter((x) => !isTaskFinished(x)).length}
          fromTeacher={project.class_project_id !== null}
        />
      )}

      {presenceRows && (
        <TeamStatus
          podId={pod.podId}
          me={userId}
          members={members.map((m) => ({ id: m.id, name: m.name }))}
          initial={presenceRows as PresenceRow[]}
          initialAway={(awayRows as AwayRow[] | null) ?? []}
          sharing={myPresence?.share_online ?? true}
        />
      )}

      <StuckCard podId={pod.podId} me={userId} projectId={project.id} tasks={stuck} names={nameOf} />

      <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        <div className="flex min-w-0 flex-col gap-7">
          <section aria-labelledby="home-my-tasks" className="rule-card tint-penna flex flex-col gap-3 px-5 py-5">
            <h3 id="home-my-tasks" className="font-heading text-[17px] leading-7 font-bold text-ink">
              {t('myTasks')}
            </h3>
            {mine.length === 0 ? (
              <p className="text-sm leading-7 text-ink">
                {unassigned > 0 ? t('noMyTasksClaim', { count: unassigned }) : t('noMyTasks')}
              </p>
            ) : (
              <ul className="flex flex-col">
                {mine.map((task) => {
                  const value = taskValueText(tProject, number, task, task.shownTotal)
                  const overdue = isOverdue(task, now)
                  return (
                    <li key={task.id} className="flex flex-col gap-1 border-b border-dashed border-ink/15 py-3 first:pt-0 last:border-b-0 last:pb-0">
                      <div className="flex min-h-7 items-center justify-between gap-2.5">
                        <span className="text-[15px] leading-7 font-semibold text-ink [overflow-wrap:anywhere]">{task.title}</span>
                        <span className={`shrink-0 rounded-lg px-2 font-meta text-xs leading-5 font-bold ${STATUS_PILL_CLASS[task.status]}`}>
                          {tProject(`status.${task.status}`)}
                        </span>
                      </div>
                      {task.givenBy && task.status !== 'done' && (
                        <p className="text-[13px] leading-6 text-ink [overflow-wrap:anywhere]">
                          {tProject('handOver.givenBy', { name: nameOf.get(task.givenBy) ?? tCommon('unknownPerson') })}
                        </p>
                      )}
                      {value && task.targetAmount !== null && (
                        <div className="flex h-5 items-center">
                          <ProgressBar value={task.shownTotal ?? 0} max={task.targetAmount} valueText={value} />
                        </div>
                      )}
                      {/* Writing happens right here in the app (0030): 書く on a
                          document task, the offer on an empty characters task. */}
                      {task.inputMode === 'document' && task.status !== 'done' && (
                        <Link href={`${board}/tasks/${task.id}/write`} className={`${primaryButtonClass} mt-1 self-start`}>
                          <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M14 6l4 4" /></svg>
                          {tProject('keepWriting')}
                        </Link>
                      )}
                      {task.inputMode === 'manual' && task.metric === 'characters' && (task.shownTotal ?? 0) === 0 && !linked.has(task.id) && task.status !== 'done' && (
                        <div className="mt-1">
                          <WriteInAppButton classId={classId} taskId={task.id} />
                        </div>
                      )}
                      {sourceOf.get(task.id)?.state === 'ok' && (
                        <div className="mt-1">
                          <OpenSourceButton
                            kind={sourceOf.get(task.id)!.kind}
                            fileId={sourceOf.get(task.id)!.file_id}
                            label={sourceOf.get(task.id)!.label}
                            changeHref={`/classes/${classId}/project/tasks/${task.id}/link`}
                            small
                          />
                        </div>
                      )}
                      {(value || task.due) && (
                        <p className={`font-meta text-xs leading-6 ${overdue ? 'font-bold text-ink' : 'text-ink'}`}>
                          {[value, task.due ? tProject(overdue ? 'overdueTask' : 'dueTask', { date: formatDate(task.due, locale) }) : null]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
            <div>
              <Link href={board} className={secondaryButtonClass}>
                {mine.length > 0 ? t('logOnBoard') : t('openBoard')}
              </Link>
            </div>
          </section>

          <section aria-label={tProject('overall', { percent })} className="rule-card flex items-center gap-6 px-5 py-5">
            <p aria-hidden className="font-heading text-[44px] leading-none font-light text-ink">
              {percent}
              <span className="text-xl">%</span>
            </p>
            <div className="flex min-w-0 flex-1 flex-col">
              <p className="text-sm leading-7 font-semibold text-ink">{t('teamProgress')}</p>
              <div className="flex h-6 items-center">
                <ProgressBar value={percent} max={100} valueText={tProject('overall', { percent })} />
              </div>
              <p className="text-[13px] leading-6 text-muted">{t('teamMembers', { count: members.length })}</p>
            </div>
          </section>
        </div>

        <aside aria-label={t('sideLabel')} className="flex min-w-0 flex-col gap-7">
          {!late && (
            <section aria-labelledby="home-checkin" className="rule-card flex flex-col px-5 py-5">
              <p className="font-meta text-xs leading-7 font-bold tracking-[0.04em] text-muted">{tProject('checkin.kicker')}</p>
              <h3 id="home-checkin" className="font-heading text-[17px] leading-7 font-bold text-ink">
                {formatDateWithWeekday(round.nextDueOn, locale)}
              </h3>
              <p className="text-[13px] leading-7 text-muted">
                {round.submitted
                  ? tProject('checkin.done', { from: formatDate(round.nextRoundStart, locale) })
                  : round.daysUntilDue > 0
                    ? tProject('checkin.left', { count: round.daysUntilDue })
                    : tProject('checkin.today')}
              </p>
              {!round.submitted && (
                <div className="pt-3">
                  <Link href={`${board}/checkin`} className={`${secondaryButtonClass} w-full`}>
                    {tProject('checkin.submit')}
                  </Link>
                </div>
              )}
            </section>
          )}

          {nextMeeting && (
            <section aria-labelledby="home-meeting" className="rule-card flex flex-col px-5 py-5">
              <p className="font-meta text-xs leading-7 font-bold tracking-[0.04em] text-muted">{tProject('meetingCard.kicker')}</p>
              <h3 id="home-meeting" className="font-heading text-[17px] leading-7 font-bold text-ink [overflow-wrap:anywhere]">
                {nextMeeting.title}
              </h3>
              <p className="text-[13px] leading-7 text-muted">
                {formatMeeting(chosenStart(nextMeeting)!, nextMeeting.durationMinutes, locale)}
              </p>
              <div className="pt-1.5">
                <Link href={`${board}/meetings/${nextMeeting.id}`} className={smallButtonClass}>
                  {tProject('meetingCard.open')}
                </Link>
              </div>
            </section>
          )}

          <section aria-labelledby="home-nudges" className="rule-card flex flex-col px-5 py-5">
            <h3 id="home-nudges" className="font-heading text-[17px] leading-7 font-bold text-ink">
              {t('nudgesHeading')}
            </h3>
            {(nudgeRows ?? []).length === 0 ? (
              <p className="text-[13px] leading-7 text-muted">{t('noNudges')}</p>
            ) : (
              <ul className="flex flex-col">
                {(nudgeRows ?? []).map((n) => (
                  <li key={n.id} className="flex items-center justify-between gap-3 text-sm leading-7 text-ink">
                    <span className="[overflow-wrap:anywhere]">{t('nudgeFrom', { name: nameOf.get(n.from_user_id) ?? tCommon('unknownPerson') })}</span>
                    <span className="shrink-0 font-meta text-xs text-muted">{formatTimeAgo(n.created_at, locale, now)}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="pt-1.5">
              <Link href="/nudges" className={smallButtonClass}>
                {t('seeNudges')}
              </Link>
            </div>
          </section>

          <ClassAnnouncements rows={announcements} />
        </aside>
      </div>
    </>
  )
}
