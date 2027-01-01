import type { ReactNode } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import type { Locale } from '@/i18n/config'
import { formatDate, formatDateTime, formatDayAgo, formatPastDate } from '@/lib/date'
import { isOverdue, projectPercent, type TaskLike } from '@/lib/project-stats'
import { tidyTotal } from '@/lib/project-board'
import type { TeamBoard } from '@/lib/teacher-board'
import { Fold } from '@/components/fold'
import { ProgressBar } from '@/components/progress-bar'
import { STATUS_PILL_CLASS, taskValueText } from '@/lib/task-text'

// A semester of check-ins from a team is a very long list: the newest, and the
// rest folded.
const NEWEST_CHECKINS = 6

// What a teacher sees of one team's project (0046): the team, how far along
// it is, its tasks, check-ins, meetings and links. View only. Used by the
// teacher's page with organizer_team_board()'s answer, and by
// /teachers/demo/board with made-up data, so the demo always shows the real
// screen. It works on the server and in the browser: no awaits here. `action`
// sits under the heading (the report link) and `nav` above the figures (the
// pills to other teams).
export function TeamBoardView({ board, action, nav, now = new Date() }: { board: TeamBoard; action?: ReactNode; nav?: ReactNode; now?: Date }) {
  const t = useTranslations('teacherBoard')
  const tProject = useTranslations('project')
  const locale = useLocale() as Locale
  const number = new Intl.NumberFormat(locale)
  const like: TaskLike[] = board.tasks.map((x, i) => ({
    id: String(i),
    ownerId: x.owner,
    metric: x.metric,
    targetAmount: x.target_amount === null ? null : Number(x.target_amount),
    status: x.status,
    total: x.total === null ? 0 : tidyTotal(Number(x.total)),
    due: x.due,
  }))
  const percent = projectPercent(like)
  const separator = locale === 'ja' ? '、' : ', '

  const checkin = (c: TeamBoard['checkins'][number], i: number) => (
    <li key={i} className="flex flex-col border-b border-dashed border-ink/15 py-2 last:border-b-0">
      <span className="text-[15px] leading-7 font-semibold text-ink [overflow-wrap:anywhere]">
        {c.name ?? t('formerMember')}
        <span className="font-meta text-xs font-normal text-muted"> · {formatDate(c.created_at, locale)}</span>
      </span>
      {c.note && <p className="text-sm leading-7 text-ink [overflow-wrap:anywhere]">{c.note}</p>}
      {c.tasks.map((s, j) => {
        const value =
          s.metric && s.total !== null && s.total !== undefined
            ? taskValueText(
                tProject,
                number,
                {
                  metric: s.metric,
                  unit: s.unit ?? null,
                  targetAmount: s.target_amount === null || s.target_amount === undefined ? null : Number(s.target_amount),
                },
                tidyTotal(Number(s.total)),
              )
            : null
        return (
          <span key={j} className="font-meta text-[13px] leading-6 text-muted [overflow-wrap:anywhere]">
            {s.title}
            {value ? ` · ${value}` : s.status ? ` · ${tProject(`status.${s.status}`)}` : ''}
          </span>
        )
      })}
    </li>
  )

  return (
    <>
      <div className="px-0.5">
        <p className="font-meta text-[13px] leading-7 text-muted">
          {board.team.name ?? t('team', { number: board.team.team_no })} · {t('readOnly')}
        </p>
        <h1 className="font-heading text-[28px] leading-tight font-bold text-ink [overflow-wrap:anywhere] lg:text-[36px]">
          {board.project.title}
        </h1>
        <p className="pt-1 text-sm leading-7 text-ink [overflow-wrap:anywhere]">{board.team.members.join(separator)}</p>
        <p className="font-meta text-[13px] leading-7 text-muted">
          {board.project.deadline ? t('due', { date: formatDate(board.project.deadline, locale) }) : t('noDeadline')}
          {board.project.status === 'done' && ` · ${t('finished')}`}
        </p>
        {action}
      </div>

      {nav}

      <section aria-label={t('percent', { percent })} className="rule-card flex items-center gap-6 px-5 py-5">
        <p aria-hidden className="font-heading text-[52px] leading-none font-light text-ink">
          {percent}
          <span className="text-2xl">%</span>
        </p>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-7 items-center">
            <ProgressBar value={percent} max={100} valueText={t('percent', { percent })} />
          </div>
          <p className="text-sm leading-7 font-semibold text-ink">{t('percent', { percent })}</p>
        </div>
      </section>

      <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <section aria-labelledby="tb-tasks" className="rule-card flex flex-col px-5 py-5">
          <h2 id="tb-tasks" className="font-heading text-[17px] leading-7 font-bold text-ink">
            {t('tasks')}
          </h2>
          {board.tasks.length === 0 && <p className="text-sm leading-7 text-muted">{t('noTasks')}</p>}
          <ul className="flex flex-col">
            {board.tasks.map((x, i) => {
              const value = taskValueText(tProject, number, { metric: x.metric, unit: x.unit, targetAmount: like[i].targetAmount }, x.total === null ? null : like[i].total)
              // As the students read it. In a finished project nothing is late any more.
              const late = board.project.status === 'active' && isOverdue(like[i], now)
              return (
                <li key={i} className="flex flex-col border-b border-dashed border-ink/15 py-2 last:border-b-0">
                  <div className="flex min-h-7 items-center justify-between gap-2.5">
                    <span className="text-[15px] leading-7 font-semibold text-ink [overflow-wrap:anywhere]">{x.title}</span>
                    <span className={`shrink-0 rounded-lg px-2 font-meta text-xs leading-5 font-bold ${STATUS_PILL_CLASS[x.status]}`}>
                      {tProject(`status.${x.status}`)}
                    </span>
                  </div>
                  <span className="font-meta text-[13px] leading-6 text-muted">
                    {x.owner ?? t('noOwner')}
                    {value && ` · ${value}`}
                    {x.due && ' · '}
                    {x.due && (
                      <span className={late ? 'font-bold text-ink' : undefined}>
                        {tProject(late ? 'overdueTask' : 'dueTask', { date: formatDate(x.due, locale) })}
                      </span>
                    )}
                  </span>
                  {value && like[i].targetAmount !== null && (
                    <div className="flex h-7 items-center">
                      <ProgressBar value={like[i].total} max={like[i].targetAmount!} valueText={value} />
                    </div>
                  )}
                  {/* A to-do has no numbers to log, so "nothing logged" would only confuse. */}
                  {x.metric !== 'status' && (
                    <span className="font-meta text-xs leading-6 text-muted">
                      {x.last_logged_at ? t('lastLogged', { when: formatDayAgo(x.last_logged_at, locale, now) }) : t('nothingLogged')}
                      {x.in_app && ` · ${t('writtenInApp')}`}
                      {x.source_kind && ` · ${t('googleLinked')}`}
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        </section>

        <div className="flex min-w-0 flex-col gap-7">
          <section aria-labelledby="tb-checkins" className="rule-card flex flex-col px-5 py-5">
            <h2 id="tb-checkins" className="font-heading text-[17px] leading-7 font-bold text-ink">
              {t('checkins')}
            </h2>
            {board.checkins.length === 0 && <p className="text-sm leading-7 text-muted">{t('noCheckins')}</p>}
            <ul className="flex flex-col">{board.checkins.slice(0, NEWEST_CHECKINS).map(checkin)}</ul>
            {board.checkins.length > NEWEST_CHECKINS && (
              <Fold label={t('olderCheckins', { count: board.checkins.length - NEWEST_CHECKINS })}>
                <ul className="flex flex-col">{board.checkins.slice(NEWEST_CHECKINS).map(checkin)}</ul>
              </Fold>
            )}
            {board.checkins_since && (
                <p className="pt-2 text-[13px] leading-6 text-muted">{t('checkinsSince', { date: formatPastDate(board.checkins_since, locale, now) })}</p>
              )}
          </section>

          {board.meetings.length > 0 && (
            <section aria-labelledby="tb-meetings" className="rule-card flex flex-col px-5 py-5">
              <h2 id="tb-meetings" className="font-heading text-[17px] leading-7 font-bold text-ink">
                {t('meetings')}
              </h2>
              <ul className="flex flex-col">
                {board.meetings.map((m, i) => (
                  <li key={i} className="flex flex-col border-b border-dashed border-ink/15 py-2 last:border-b-0">
                    <span className="text-[15px] leading-7 font-semibold text-ink [overflow-wrap:anywhere]">{m.title}</span>
                    <span className="font-meta text-[13px] leading-6 text-muted">
                      {m.starts_at ? formatDateTime(m.starts_at, locale, now) : t('meetingOpen')}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {board.links.length > 0 && (
            <section aria-labelledby="tb-links" className="rule-card flex flex-col px-5 py-5">
              <h2 id="tb-links" className="font-heading text-[17px] leading-7 font-bold text-ink">
                {t('links')}
              </h2>
              <ul className="flex flex-col">
                {board.links.map((l, i) => (
                  <li key={i} className="border-b border-dashed border-ink/15 py-1 last:border-b-0">
                    <a
                      href={l.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-11 items-center text-[15px] font-semibold text-ink underline underline-offset-4 [overflow-wrap:anywhere]"
                    >
                      {l.title}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      <p className="text-[13px] leading-7 text-muted">{t('notShown')}</p>
    </>
  )
}
