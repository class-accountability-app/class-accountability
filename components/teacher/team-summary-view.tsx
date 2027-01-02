import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import type { Locale } from '@/i18n/config'
import { formatDayAgo, formatPastDate } from '@/lib/date'
import { TEAM_PROGRESS_ID } from '@/lib/next-step'
import { projectIdAt, type FinishedProjectRow, type TeamProjectRow } from '@/lib/teacher-board'
import { expectedPercent, teamOnTrack, teamPace, type TeamSummaryRow } from '@/lib/team-summary'
import { ProgressBar } from '@/components/progress-bar'
import { PACE_PILL } from './pace-pill'

// チームの進み具合, the teacher's view of the class (0027): the numbers at a
// glance, then one block per team with a line per active project (0045: a team
// can run several), and the finished ones. Drawn by the class page
// (team-summary.tsx reads the database) and by the public demo.
export function TeamSummaryView({
  rows,
  roster,
  health,
  boards,
  finished,
  csv,
  boardHref,
  reportHref,
  now = new Date(),
}: {
  rows: TeamSummaryRow[]
  // Names by team number (0036); none before it.
  roster: { display_name: string; team_no: number | null; team_name: string | null }[]
  health: { links: number; lost: number; stuck: number } | null
  // Which project each line is, for the link to its board.
  boards: TeamProjectRow[]
  finished: FinishedProjectRow[]
  csv: { href: string; download?: string }
  boardHref: (projectId: string) => string
  reportHref: (projectId: string) => string
  now?: Date
}) {
  const t = useTranslations('teacher')
  const locale = useLocale() as Locale
  const namesByTeam = new Map<number, string[]>()
  const teamName = new Map<number, string>()
  for (const r of roster) {
    if (r.team_no === null) continue
    namesByTeam.set(r.team_no, [...(namesByTeam.get(r.team_no) ?? []), r.display_name])
    if (r.team_name) teamName.set(r.team_no, r.team_name)
  }
  const separator = locale === 'ja' ? '、' : ', '
  const paceOf = (r: TeamSummaryRow) =>
    teamPace(
      { hasProject: r.has_project, percent: r.percent, startDate: r.start_date, deadline: r.deadline, lastActivity: r.last_activity },
      now,
    )
  // One block per team; its rows are its active projects (or one empty row).
  const teams = new Map<number, TeamSummaryRow[]>()
  for (const r of rows) teams.set(r.team_no, [...(teams.get(r.team_no) ?? []), r])
  // The numbers at a glance (screen D): whole-class counts only. A team is on
  // track when every project it has begun is.
  const withProject = rows.filter((r) => r.has_project)
  const onTrack = [...teams.values()].filter((list) => teamOnTrack(list.map(paceOf))).length
  const average = withProject.length > 0 ? Math.round(withProject.reduce((a, r) => a + r.percent, 0) / withProject.length) : null
  const checkedIn = withProject.reduce((a, r) => a + r.checkins_this_round, 0)
  const inProjects = withProject.reduce((a, r) => a + r.members, 0)
  const stats = [
    { label: t('stats.onTrack'), value: `${onTrack} / ${teams.size}` },
    { label: t('stats.average'), value: average === null ? '—' : `${average}%` },
    { label: t('stats.checkins'), value: `${checkedIn} / ${inProjects}` },
  ]

  return (
    <section id={TEAM_PROGRESS_ID} aria-labelledby="team-summary-heading" className="flex w-full scroll-mt-4 flex-col gap-3.5">
      <div>
        <h2 id="team-summary-heading" className="font-heading text-[17px] leading-7 font-bold text-ink">
          {t('title')}
        </h2>
        <p className="text-[13px] leading-7 text-muted">{t('why')}</p>
      </div>
      {health && (health.lost > 0 || health.stuck > 0) && (
        <div role="status" className="rule-card tint-hudson px-5 py-4 text-sm leading-6 text-ink">
          {health.lost > 0 && <p>{t('googleLost', { count: health.lost, links: health.links })}</p>}
          {health.stuck > 0 && <p>{t('googleStuck', { count: health.stuck, links: health.links })}</p>}
        </div>
      )}
      {rows.length > 0 && (
        <dl className="grid grid-cols-3 gap-3">
          {stats.map((s) => (
            <div key={s.label} className="rule-card flex flex-col gap-1 px-4 py-4">
              <dt className="text-xs leading-5 font-semibold text-muted">{s.label}</dt>
              <dd className="font-heading text-2xl leading-tight font-bold text-ink">{s.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {rows.length > 0 && (
        <a
          href={csv.href}
          download={csv.download}
          className="inline-flex min-h-11 items-center self-start text-[13px] font-semibold text-accent-text underline underline-offset-4"
        >
          {t('downloadCsv')}
        </a>
      )}
      {rows.length === 0 ? (
        <p className="text-sm leading-7 text-muted">{t('noTeams')}</p>
      ) : (
        <ul className="rule-card flex flex-col px-5 py-5">
          {[...teams.entries()].map(([teamNo, list]) => {
            const first = list[0]
            return (
              <li key={teamNo} className="flex flex-col border-b border-dashed border-border py-1.5 last:border-b-0">
                <div className="flex min-h-7 items-center justify-between gap-2.5">
                  <span className="text-[15px] leading-7 font-semibold text-ink">
                    {teamName.get(teamNo) ?? t('team', { number: teamNo })}
                    <span className="font-meta text-xs font-normal text-muted"> · {t('members', { count: first.members })}</span>
                  </span>
                  {!first.has_project && (
                    <span className={`shrink-0 rounded-lg px-2 font-meta text-xs leading-5 font-bold ${PACE_PILL.notStarted}`}>
                      {t('pace.notStarted')}
                    </span>
                  )}
                </div>
                {namesByTeam.has(teamNo) && (
                  <p className="text-[13px] leading-6 text-ink [overflow-wrap:anywhere]">
                    {namesByTeam.get(teamNo)!.join(separator)}
                  </p>
                )}
                {!first.has_project && <p className="font-meta text-xs leading-7 text-muted">{t('noProject')}</p>}
                {first.has_project &&
                  list.map((r, i) => {
                    const pace = paceOf(r)
                    const expected = r.start_date ? expectedPercent(r.start_date, r.deadline, now) : null
                    const label = t('progress', { percent: r.percent })
                    const boardId = projectIdAt(boards, teamNo, i)
                    return (
                      <div key={i} className="flex flex-col pt-1">
                        <div className="flex min-h-7 items-center justify-between gap-2.5">
                          <span className="min-w-0 text-sm leading-7 text-ink [overflow-wrap:anywhere]">
                            {r.project_title ?? ''}
                          </span>
                          <span className={`shrink-0 rounded-lg px-2 font-meta text-xs leading-5 font-bold ${PACE_PILL[pace]}`}>
                            {t(`pace.${pace}`)}
                          </span>
                        </div>
                        <div className="flex h-7 items-center">
                          <ProgressBar value={r.percent} max={100} valueText={label} />
                        </div>
                        <p className="font-meta text-xs leading-7 text-muted">
                          {label}
                          {expected !== null && ` · ${t('expected', { percent: expected })}`}
                          {' · '}
                          {r.last_activity ? t('lastActivity', { when: formatDayAgo(r.last_activity, locale, now) }) : t('noActivity')}
                          {' · '}
                          {t('checkins', { count: r.checkins_this_round, members: r.members })}
                        </p>
                        {boardId && (
                          <Link
                            href={boardHref(boardId)}
                            className="inline-flex min-h-11 items-center self-start text-[13px] font-semibold text-accent-text underline underline-offset-4"
                          >
                            {t('openBoard')}
                          </Link>
                        )}
                      </div>
                    )
                  })}
              </li>
            )
          })}
        </ul>
      )}
      {finished.length > 0 && (
        <div className="flex flex-col gap-2 pt-3.5">
          <h3 id="finished-projects-heading" className="font-heading text-[17px] leading-7 font-bold text-ink">
            {t('finished.heading')}
          </h3>
          <p className="text-[13px] leading-7 text-muted">{t('finished.why')}</p>
          <ul aria-labelledby="finished-projects-heading" className="rule-card flex flex-col px-5 py-4">
            {finished.map((f) => {
              const team = f.team_name ?? t('team', { number: f.team_no })
              return (
                <li key={f.project_id} className="flex flex-col border-b border-dashed border-border py-1.5 last:border-b-0">
                  <span className="text-[15px] leading-7 font-semibold text-ink [overflow-wrap:anywhere]">
                    {f.project_title}
                    <span className="font-meta text-xs font-normal text-muted"> · {team}</span>
                  </span>
                  {f.finished_at && (
                    <span className="font-meta text-xs leading-6 text-muted">{t('finished.on', { date: formatPastDate(f.finished_at, locale, now) })}</span>
                  )}
                  <span className="flex flex-wrap gap-x-4">
                    <Link
                      href={reportHref(f.project_id)}
                      className="inline-flex min-h-11 items-center text-[13px] font-semibold text-accent-text underline underline-offset-4"
                    >
                      {t('finished.openReport')}
                    </Link>
                    <Link
                      href={boardHref(f.project_id)}
                      className="inline-flex min-h-11 items-center text-[13px] font-semibold text-accent-text underline underline-offset-4"
                    >
                      {t('finished.openBoard')}
                    </Link>
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
      <p className="text-[13px] leading-7 text-muted">{t('privacy')}</p>
    </section>
  )
}
