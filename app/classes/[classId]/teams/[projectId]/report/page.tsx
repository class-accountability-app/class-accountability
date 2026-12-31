import type { Metadata } from 'next'
import Link from 'next/link'
import { cache } from 'react'
import { notFound, redirect } from 'next/navigation'
import { getLocale, getTranslations } from 'next-intl/server'
import type { Locale } from '@/i18n/config'
import { createClient } from '@/lib/supabase/server'
import { formatClock, formatDate, formatFullDate, tokyoToday } from '@/lib/date'
import { isTaskFinished, projectPercent, type TaskLike } from '@/lib/project-stats'
import { tidyTotal } from '@/lib/project-board'
import { reportCounts, taskOutcome, type TaskOutcome } from '@/lib/project-report'
import type { TaskMetric, TaskStatus } from '@/lib/tasks'
import { secondaryButtonClass } from '@/components/buttons'
import { PrintButton } from '@/components/print-button'
import { taskValueText } from '../../../project/load'

type Params = Promise<{ classId: string; projectId: string }>

// organizer_team_board() (0046): the header and the team's links.
type Board = {
  project: { title: string; start_date: string; deadline: string | null; status: 'active' | 'done' }
  team: { name: string | null; team_no: number }
  links: { title: string; url: string }[]
}
// organizer_project_report() (0061): the figures.
type Report = {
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

// Both functions answer only the class's organizer (null for anyone else).
// cache(): the title and the page share one round trip.
const load = cache(async (projectId: string) => {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { user: null, board: null, report: null }
  const [{ data: board }, { data: report }] = await Promise.all([
    supabase.rpc('organizer_team_board', { p_project: projectId }),
    supabase.rpc('organizer_project_report', { p_project: projectId }),
  ])
  return { user, board: board as Board | null, report: report as Report | null }
})

// The title names the file in Chrome's "Save as PDF".
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { projectId } = await params
  const [{ board }, t] = await Promise.all([load(projectId), getTranslations('teacherBoard')])
  if (!board) return {}
  return { title: { absolute: `${board.project.title} — ${board.team.name ?? t('team', { number: board.team.team_no })}` } }
}

const OUTCOME_PILL: Record<TaskOutcome, string> = {
  done: 'bg-tint-olive text-ink',
  doneLate: 'bg-tint-olive text-ink shadow-[inset_0_0_0_1.5px_var(--ink)]',
  overdue: 'bg-tint-hudson text-ink shadow-[inset_0_0_0_1.5px_var(--ink)]',
  open: 'bg-surface text-ink shadow-[inset_0_0_0_1px_var(--color-border)]',
}

const th = 'px-2 py-1.5 text-left font-meta text-xs leading-5 font-bold text-muted'
const td = 'px-2 py-1.5 align-top text-sm leading-6 text-ink [overflow-wrap:anywhere]'

// The end-of-project report (0061): one page the teacher prints or saves as a
// PDF, for a finished project (or a running one, "as of" today). Built only
// from what the read-only board already shows, plus the day each task was
// done and per-member counts made in the database. No writing, memos, 声かけ,
// votes, meeting notes, emails or ids.
export default async function ProjectReportPage({ params }: { params: Params }) {
  const { classId, projectId } = await params
  const [{ user, board, report }, t, tBoard, tProject, locale] = await Promise.all([
    load(projectId),
    getTranslations('teacherReport'),
    getTranslations('teacherBoard'),
    getTranslations('project'),
    getLocale() as Promise<Locale>,
  ])
  if (!user) redirect('/login')
  // The project must belong to the class in the URL.
  if (!board || !report || report.class_id !== classId) notFound()

  const now = new Date()
  const number = new Intl.NumberFormat(locale)
  const finished = board.project.status === 'done'
  const asOf = finished && report.finished_at ? tokyoToday(new Date(report.finished_at)) : tokyoToday(now)

  const like: TaskLike[] = report.tasks.map((x, i) => ({
    id: String(i),
    ownerId: x.owner,
    metric: x.metric,
    targetAmount: x.target_amount === null ? null : Number(x.target_amount),
    status: x.status,
    total: x.total === null ? 0 : tidyTotal(Number(x.total)),
    due: x.due,
  }))
  const outcomes = report.tasks.map((x, i) =>
    taskOutcome({ finished: isTaskFinished(like[i]), due: x.due, doneOn: x.done_on }, asOf),
  )
  const counts = reportCounts(
    report.tasks.map((x, i) => ({ finished: isTaskFinished(like[i]), due: x.due, doneOn: x.done_on })),
    asOf,
  )
  const percent = projectPercent(like)
  const team = board.team.name ?? tBoard('team', { number: board.team.team_no })
  const start = formatFullDate(board.project.start_date, locale)

  const stats = [
    { label: t('stats.percent'), value: `${percent}%` },
    { label: t('stats.tasksDone'), value: t('stats.ofTotal', { count: counts.done + counts.doneLate, total: counts.total }) },
    { label: t('stats.doneLate'), value: number.format(counts.doneLate) },
    { label: t('stats.overdue'), value: number.format(counts.overdue) },
    { label: t('stats.checkins'), value: number.format(report.checkins_total) },
    { label: t('stats.meetings'), value: number.format(report.meetings_held.length) },
  ]

  return (
    <div className="flex flex-1 flex-col px-4 pt-7 pb-8 sm:px-6 print:p-0">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-7 print:gap-5">
        <div className="print-hidden flex flex-col gap-2 px-0.5">
          <p className="text-sm leading-7 text-muted">{t('hint')}</p>
          <div className="flex flex-wrap items-center gap-3">
            <PrintButton label={t('print')} />
            <Link href={`/classes/${classId}/teams/${projectId}`} className={secondaryButtonClass}>
              {t('back')}
            </Link>
          </div>
        </div>

        <header className="flex flex-col px-0.5">
          <p className="font-meta text-[13px] leading-7 text-muted [overflow-wrap:anywhere]">
            {t('kicker')} · {report.class_name} · {team}
          </p>
          <h1 className="font-heading text-[28px] leading-tight font-bold text-ink [overflow-wrap:anywhere]">
            {board.project.title}
          </h1>
          <p className="pt-1 text-sm leading-7 text-ink">
            {board.project.deadline
              ? t('period', { start, end: formatFullDate(board.project.deadline, locale) })
              : t('periodOpen', { start })}
          </p>
          <p className="font-meta text-[13px] leading-7 text-muted">
            {finished && report.finished_at
              ? t('finishedOn', { date: formatFullDate(report.finished_at, locale) })
              : t('asOf', { date: formatFullDate(asOf, locale) })}
            {' · '}
            {t('made', { date: formatFullDate(now, locale) })}
          </p>
        </header>

        <section aria-labelledby="rp-summary" className="flex flex-col gap-3 break-inside-avoid">
          <h2 id="rp-summary" className="font-heading text-[17px] leading-7 font-bold text-ink">
            {t('summary')}
          </h2>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {stats.map((s) => (
              <div key={s.label} className="rule-card flex flex-col gap-1 px-4 py-3">
                <dt className="text-xs leading-5 font-semibold text-muted">{s.label}</dt>
                <dd className="font-heading text-2xl leading-tight font-bold text-ink">{s.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="rp-tasks" className="flex flex-col gap-2">
          <h2 id="rp-tasks" className="font-heading text-[17px] leading-7 font-bold text-ink">
            {t('tasks')}
          </h2>
          {report.tasks.length === 0 ? (
            <p className="text-sm leading-7 text-muted">{tBoard('noTasks')}</p>
          ) : (
            <div className="overflow-x-auto print:overflow-visible" role="region" aria-labelledby="rp-tasks" tabIndex={0}>
              <table className="w-full min-w-[34rem] border-collapse print:min-w-0">
                <thead>
                  <tr className="border-b border-ink/30">
                    <th scope="col" className={th}>{t('col.task')}</th>
                    <th scope="col" className={th}>{t('col.result')}</th>
                    <th scope="col" className={th}>{t('col.owner')}</th>
                    <th scope="col" className={th}>{t('col.progress')}</th>
                    <th scope="col" className={th}>{t('col.due')}</th>
                    <th scope="col" className={th}>{t('col.doneOn')}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.tasks.map((x, i) => {
                    const value = taskValueText(
                      tProject,
                      number,
                      { metric: x.metric, unit: x.unit, targetAmount: like[i].targetAmount },
                      x.total === null ? null : like[i].total,
                    )
                    return (
                      <tr key={i} className="border-b border-dashed border-ink/15 break-inside-avoid">
                        <td className={`${td} font-semibold`}>{x.title}</td>
                        <td className={td}>
                          <span className={`inline-block rounded-lg px-2 font-meta text-xs leading-5 font-bold whitespace-nowrap ${OUTCOME_PILL[outcomes[i]]}`}>
                            {t(`outcome.${outcomes[i]}`)}
                          </span>
                        </td>
                        <td className={`${td} min-w-16`}>{x.owner ?? tBoard('noOwner')}</td>
                        <td className={td}>{value ?? tProject(`status.${x.status}`)}</td>
                        <td className={`${td} whitespace-nowrap`}>{x.due ? formatDate(x.due, locale) : t('none')}</td>
                        <td className={`${td} whitespace-nowrap`}>{x.done_on ? formatDate(x.done_on, locale) : t('none')}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section aria-labelledby="rp-members" className="flex flex-col gap-2 break-inside-avoid">
          <h2 id="rp-members" className="font-heading text-[17px] leading-7 font-bold text-ink">
            {t('members')}
          </h2>
          <div className="overflow-x-auto print:overflow-visible" role="region" aria-labelledby="rp-members" tabIndex={0}>
            <table className="w-full border-collapse print:min-w-0">
              <thead>
                <tr className="border-b border-ink/30">
                  <th scope="col" className={th}>{t('col.name')}</th>
                  <th scope="col" className={th}>{t('col.owned')}</th>
                  <th scope="col" className={th}>{t('col.done')}</th>
                  <th scope="col" className={th}>{t('col.checkins')}</th>
                </tr>
              </thead>
              <tbody>
                {report.members.map((m, i) => (
                  <tr key={i} className="border-b border-dashed border-ink/15">
                    <th scope="row" className={`${td} text-left font-semibold`}>{m.name}</th>
                    <td className={td}>{number.format(m.tasks_owned)}</td>
                    <td className={td}>{number.format(m.tasks_done)}</td>
                    <td className={td}>{number.format(m.checkins)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[13px] leading-6 text-muted">{t('membersNote')}</p>
        </section>

        <section aria-labelledby="rp-meetings" className="flex flex-col gap-1 break-inside-avoid">
          <h2 id="rp-meetings" className="font-heading text-[17px] leading-7 font-bold text-ink">
            {t('meetings')}
          </h2>
          {report.meetings_held.length === 0 ? (
            <p className="text-sm leading-7 text-muted">{t('noMeetings')}</p>
          ) : (
            <ul className="flex flex-col">
              {report.meetings_held.map((m, i) => (
                <li key={i} className="text-sm leading-7 text-ink [overflow-wrap:anywhere]">
                  {formatFullDate(m.starts_at, locale)} {formatClock(m.starts_at, locale)} · {m.title}
                </li>
              ))}
            </ul>
          )}
        </section>

        {board.links.length > 0 && (
          <section aria-labelledby="rp-links" className="flex flex-col gap-1 break-inside-avoid">
            <h2 id="rp-links" className="font-heading text-[17px] leading-7 font-bold text-ink">
              {tBoard('links')}
            </h2>
            <ul className="flex flex-col">
              {board.links.map((l, i) => (
                <li key={i} className="text-sm leading-7 text-ink [overflow-wrap:anywhere]">
                  {l.title} · <span className="font-meta text-[13px] text-muted">{l.url}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <footer className="flex flex-col border-t border-ink/30 pt-3 text-[13px] leading-6 text-muted">
          <p>{tBoard('checkinsSince', { date: formatFullDate(report.checkins_since, locale) })}</p>
          <p>{tBoard('notShown')}</p>
        </footer>
      </div>
    </div>
  )
}
