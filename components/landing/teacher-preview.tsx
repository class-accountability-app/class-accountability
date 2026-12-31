import { getLocale, getTranslations } from 'next-intl/server'
import type { Locale } from '@/i18n/config'
import { formatDayAgo } from '@/lib/date'
import { demoClass, summaryRows } from '@/lib/demo-class'
import { teamPace } from '@/lib/team-summary'
import { PACE_PILL } from '@/components/teacher/pace-pill'

// The picture at the top of /teachers: the teams of the demo's class
// (lib/demo-class.ts), in the words and colours of the real summary
// (components/teacher/team-summary-view.tsx), so 「デモを試す」 opens the class
// in the picture. Decoration for sighted users; screen readers get the
// figcaption.
export async function TeacherPreview() {
  const [t, tTeacher, locale] = await Promise.all([
    getTranslations('forTeachers.preview'),
    getTranslations('teacher'),
    getLocale() as Promise<Locale>,
  ])
  const now = new Date()
  const demo = demoClass(locale, now)
  const teams = summaryRows(demo, now).map((row, i) => ({
    ...row,
    name: demo.teams[i].name,
    pace: teamPace({ hasProject: row.has_project, percent: row.percent, startDate: row.start_date, deadline: row.deadline, lastActivity: row.last_activity }, now),
  }))
  const sum = (of: (team: (typeof teams)[number]) => number) => teams.reduce((a, team) => a + of(team), 0)
  const stats = [
    [tTeacher('stats.onTrack'), `${teams.filter((x) => x.pace === 'onTrack').length} / ${teams.length}`],
    [tTeacher('stats.average'), `${Math.round(sum((x) => x.percent) / teams.length)}%`],
    [tTeacher('stats.checkins'), `${sum((x) => x.checkins_this_round)} / ${sum((x) => x.members)}`],
  ]

  return (
    <figure className="relative z-[1] m-0" style={{ animation: 'lp-launch 1.1s cubic-bezier(.2,.9,.25,1) 0.55s both' }}>
      <figcaption className="sr-only">{t('description')}</figcaption>
      <div aria-hidden className="overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_1px_3px_rgba(0,0,0,0.12),0_6px_16px_2px_rgba(0,0,0,0.06)]">
        <div className="flex h-[38px] items-center gap-1.5 border-b border-border bg-surface-container px-3.5">
          <span className="size-[9px] rounded-full border border-outline" />
          <span className="size-[9px] rounded-full border border-outline" />
          <span className="size-[9px] rounded-full border border-outline" />
          <span className="mr-10 grow text-center font-meta text-xs text-muted">{t('host')}</span>
        </div>
        <div className="flex flex-col gap-4 px-4 py-5 text-ink sm:px-7 sm:py-6">
          <div>
            <div className="font-meta text-xs text-muted">{demo.details.name}</div>
            <div className="font-heading text-xl font-bold">{tTeacher('title')}</div>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            {stats.map(([label, value]) => (
              <div key={label} className="flex flex-col justify-between gap-1 rounded-lg border border-border px-2.5 py-2.5 sm:px-3">
                <span className="text-[11px] leading-4 font-semibold text-muted">{label}</span>
                <span className="font-heading text-lg leading-tight font-bold sm:text-xl">{value}</span>
              </div>
            ))}
          </div>
          <div className="flex flex-col">
            {teams.map((team, i) => (
              <div key={team.name} className="flex flex-col gap-1.5 border-b border-dashed border-border py-3 first:pt-0 last:border-b-0 last:pb-0">
                <div className="flex items-center justify-between gap-2.5">
                  <span className="min-w-0 text-[15px] leading-6 font-semibold">{team.name}</span>
                  <span className={`shrink-0 rounded-lg px-2 font-meta text-xs leading-5 font-bold ${PACE_PILL[team.pace]}`}>
                    {tTeacher(`pace.${team.pace}`)}
                  </span>
                </div>
                <div className="text-[13px] leading-5">{team.project_title}</div>
                <div className="h-1.5 overflow-hidden rounded-full bg-border">
                  <div
                    className="h-full origin-left rounded-full bg-ink"
                    style={{ width: `${team.percent}%`, animation: `lp-fill 1.1s cubic-bezier(.3,.8,.3,1) ${1.3 + i * 0.15}s both` }}
                  />
                </div>
                <div className="font-meta text-xs leading-5 text-muted">
                  {tTeacher('progress', { percent: team.percent })}
                  {' · '}
                  {tTeacher('lastActivity', { when: formatDayAgo(team.last_activity!, locale, now) })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </figure>
  )
}
