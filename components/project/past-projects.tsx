import Link from 'next/link'
import { getLocale, getTranslations } from 'next-intl/server'
import type { Locale } from '@/i18n/config'
import { formatPastDate } from '@/lib/date'
import { Fold } from '@/components/fold'

export type PastProject = { id: string; title: string; finished_at: string }

// The rest go under one line.
const SHOWN = 5

// これまでのプロジェクト: the way to each finished project's まとめ (and to
// reopening it), newest first. On the board at all times: it used to show only
// while the team had nothing going on (2027-01-02).
export async function PastProjects({ classId, projects }: { classId: string; projects: readonly PastProject[] }) {
  if (projects.length === 0) return null
  const [t, locale] = await Promise.all([getTranslations('project'), getLocale() as Promise<Locale>])
  const row = (p: PastProject) => (
    <li key={p.id}>
      <Link
        href={`/classes/${classId}/project/history/${p.id}`}
        className="text-[15px] leading-7 font-semibold text-accent-text underline underline-offset-4 [overflow-wrap:anywhere]"
      >
        {p.title}
      </Link>
      <p className="font-meta text-xs leading-7 text-muted">{t('history.finished', { date: formatPastDate(p.finished_at, locale) })}</p>
    </li>
  )
  return (
    <section aria-labelledby="history-heading" className="flex flex-col gap-3.5">
      <h2 id="history-heading" className="px-0.5 font-heading text-[17px] leading-7 font-bold text-ink">
        {t('history.heading')}
      </h2>
      <div className="rule-card flex flex-col px-5 py-5">
        <ul className="flex flex-col">{projects.slice(0, SHOWN).map(row)}</ul>
        {projects.length > SHOWN && (
          <Fold small label={t('history.older', { count: projects.length - SHOWN })}>
            <ul className="flex flex-col">{projects.slice(SHOWN).map(row)}</ul>
          </Fold>
        )}
      </div>
    </section>
  )
}
