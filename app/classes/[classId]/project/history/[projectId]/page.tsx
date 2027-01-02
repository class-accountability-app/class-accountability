import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getLocale, getTranslations } from 'next-intl/server'
import type { Locale } from '@/i18n/config'
import { createPageClient } from '@/lib/supabase/server'
import { formatPastDate } from '@/lib/date'
import { projectPercent, type TaskLike } from '@/lib/project-stats'
import { tidyTotal } from '@/lib/project-board'
import { Fold } from '@/components/fold'
import { ProgressBar } from '@/components/progress-bar'
import { chosenStart, fixedMeetings, formatMeeting, loadMeetingNotes, loadPolls } from '../../meetings/load'
import { STATUS_PILL_CLASS, taskValueText, type TaskRow } from '../../load'
import { CopyProjectButton, ReopenProjectButton } from './go-on-buttons'
import { pageTitle } from '@/lib/page-title'

export const generateMetadata = () => pageTitle('history')

// まとめ (feature batch 1): a finished project as the team left it: who owned
// which task, the final numbers and how many times each member checked in.
// RLS shows it only to the team's current members; nothing new is stored.
export default async function ProjectWrapUp({ params }: { params: Promise<{ classId: string; projectId: string }> }) {
  const { classId, projectId } = await params
  const supabase = await createPageClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: project } = await supabase
    .from('projects')
    .select('id, title, start_date, deadline, finished_at, status, pairing_id')
    .eq('id', projectId)
    .maybeSingle()
  if (!project || project.status !== 'done') notFound()

  const [{ data: taskRows }, { data: totalRows }, { data: memberRows }, { data: checkinRows }, { count: goingOn }, polls, t, tCommon, locale] =
    await Promise.all([
      supabase
        .from('project_tasks')
        .select('id, title, owner_id, metric, unit, target_amount, status, due, input_mode')
        .eq('project_id', projectId)
        .order('position')
        .order('created_at'),
      supabase.rpc('project_task_totals', { p_project: projectId }),
      supabase
        .from('pairing_members')
        .select('user_id, profiles(display_name)')
        .eq('pairing_id', project.pairing_id),
      supabase.from('project_checkins').select('user_id').eq('project_id', projectId),
      supabase.from('projects').select('id', { count: 'exact', head: true }).eq('pairing_id', project.pairing_id).eq('status', 'active'),
      loadPolls(supabase, projectId),
      getTranslations('wrapUp'),
      getTranslations('common'),
      getLocale() as Promise<Locale>,
    ])
  // Also one that was still to come when the project was finished: a link to it
  // (a calendar, a notification) leads here.
  const meetings = fixedMeetings(polls)
  const [tProject, meetingNotes] = await Promise.all([getTranslations('project'), loadMeetingNotes(supabase, meetings)])
  const tasks = (taskRows as TaskRow[] | null) ?? []
  const totals = new Map(
    ((totalRows ?? []) as { task_id: string; total: number | string }[]).map((r) => [r.task_id, tidyTotal(Number(r.total))])
  )
  const names = new Map(
    (memberRows ?? []).map((m) => [
      m.user_id,
      (m.profiles as unknown as { display_name: string } | null)?.display_name ?? tCommon('unknownPerson'),
    ])
  )
  const like: TaskLike[] = tasks.map((x) => ({
    id: x.id,
    ownerId: x.owner_id,
    metric: x.metric,
    targetAmount: x.target_amount === null ? null : Number(x.target_amount),
    status: x.status,
    total: totals.get(x.id) ?? 0,
    due: x.due,
  }))
  const percent = projectPercent(like)
  const number = new Intl.NumberFormat(locale)
  const checkins = new Map<string, number>()
  for (const c of checkinRows ?? []) checkins.set(c.user_id, (checkins.get(c.user_id) ?? 0) + 1)

  return (
    // Soft pastel (2026-11-06): a finished project is "done", so its result
    // sits on Farmer's Market (olive); tasks and members side by side from 1024px.
    <div className="flex flex-1 flex-col px-4 py-7 sm:px-6">
      <div className="mx-auto flex w-full max-w-md flex-col gap-7 md:max-w-xl lg:max-w-5xl">
        <Link
          href={`/classes/${classId}/project`}
          className="-mb-2 -ml-2 inline-flex min-h-11 items-center self-start rounded-full px-2 text-sm font-semibold text-ink hover:bg-surface-container"
        >
          {t('back')}
        </Link>
        <div className="px-0.5">
          <p className="font-meta text-[13px] leading-7 text-muted">{t('kicker')}</p>
          <h1 className="font-heading text-[28px] leading-tight font-bold text-ink [overflow-wrap:anywhere] lg:text-[36px]">{project.title}</h1>
          <p className="pt-1 font-meta text-[13px] leading-7 text-muted">
            {t('dates', { start: formatPastDate(project.start_date, locale), end: formatPastDate(project.finished_at, locale) })}
          </p>
        </div>

        <section aria-label={t('percent', { percent })} className="rule-card flex items-center gap-6 bg-tint-olive px-5 py-5 shadow-none">
          <p aria-hidden className="font-heading text-[52px] leading-none font-light text-ink">
            {percent}
            <span className="text-2xl">%</span>
          </p>
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex h-7 items-center">
              <ProgressBar value={percent} max={100} valueText={t('percent', { percent })} />
            </div>
            <p className="text-sm leading-7 font-semibold text-ink">
              {percent === 100 && '✓ '}
              {t('percent', { percent })}
            </p>
          </div>
        </section>

        <div className="grid gap-7 lg:grid-cols-2 lg:items-start">

        <section aria-labelledby="wrap-tasks" className="rule-card flex flex-col px-5 py-5">
          <h2 id="wrap-tasks" className="font-heading text-[17px] leading-7 font-bold text-ink">
            {t('tasks')}
          </h2>
          <ul className="flex flex-col">
            {tasks.map((x, i) => {
              const value = taskValueText(tProject, number, { metric: x.metric, unit: x.unit, targetAmount: like[i].targetAmount }, like[i].total)
              return (
                <li key={x.id} className="flex flex-col border-b border-dashed border-ink/15 py-2 last:border-b-0">
                  <div className="flex min-h-7 items-center justify-between gap-2.5">
                    <span className="text-[15px] leading-7 font-semibold text-ink [overflow-wrap:anywhere]">{x.title}</span>
                    <span className={`shrink-0 rounded-lg px-2 font-meta text-xs leading-5 font-bold ${STATUS_PILL_CLASS[x.status]}`}>
                      {tProject(`status.${x.status}`)}
                    </span>
                  </div>
                  <span className="font-meta text-[13px] leading-6 text-muted">
                    {x.owner_id ? names.get(x.owner_id) ?? t('formerMember') : t('noOwner')}
                    {value && ` · ${value}`}
                  </span>
                  {value && like[i].targetAmount !== null && (
                    <div className="flex h-7 items-center">
                      <ProgressBar value={like[i].total} max={like[i].targetAmount!} valueText={value} />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </section>

        <section aria-labelledby="wrap-members" className="rule-card flex flex-col px-5 py-5">
          <h2 id="wrap-members" className="font-heading text-[17px] leading-7 font-bold text-ink">
            {t('members')}
          </h2>
          <ul className="flex flex-col">
            {[...names.entries()].map(([id, name]) => {
              const owned = tasks.filter((x) => x.owner_id === id)
              return (
                <li key={id} className="flex items-center gap-3 border-b border-dashed border-ink/15 py-2.5 last:border-b-0">
                  <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink font-heading text-sm font-bold text-page-bg">
                    {[...name][0] ?? '?'}
                  </span>
                  {/* A long name gets a line of its own, above its numbers. */}
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3">
                    <span className="min-w-0 grow text-[15px] leading-7 font-semibold text-ink [overflow-wrap:anywhere]">{name}</span>
                    <span className="shrink-0 rounded-full bg-surface-container px-3 py-1 font-meta text-xs leading-5 text-ink">
                      {t('memberLine', {
                        done: owned.filter((x) => x.status === 'done').length,
                        total: owned.length,
                        checkins: checkins.get(id) ?? 0,
                      })}
                    </span>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
        </div>

        {/* What was decided stays readable here; a finished project is read-only. */}
        {meetings.length > 0 && (
          <section aria-labelledby="wrap-meetings" className="rule-card flex flex-col px-5 py-5">
            <h2 id="wrap-meetings" className="font-heading text-[17px] leading-7 font-bold text-ink">
              {t('meetings')}
            </h2>
            <ul className="flex flex-col">
              {meetings.map((m) => {
                const note = meetingNotes.get(m.id)
                return (
                  <li key={m.id} className="flex flex-col border-b border-dashed border-ink/15 py-2 last:border-b-0">
                    <span className="text-[15px] leading-7 font-semibold text-ink [overflow-wrap:anywhere]">{m.title}</span>
                    <span className="font-meta text-[13px] leading-6 text-muted">{formatMeeting(chosenStart(m)!, m.durationMinutes, locale)}</span>
                    {note && (
                      <Fold small label={t('meetingNote')}>
                        <p className="pb-2 text-sm leading-7 whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">{note}</p>
                      </Fold>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        <div className="rule-card flex flex-col gap-5 px-5 py-5">
          <ReopenProjectButton classId={classId} projectId={project.id} />
          <CopyProjectButton classId={classId} projectId={project.id} goingOn={goingOn ?? 0} />
        </div>
      </div>
    </div>
  )
}
