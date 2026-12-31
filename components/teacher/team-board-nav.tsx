import Link from 'next/link'
import { useTranslations } from 'next-intl'
import type { TeamProjectRow } from '@/lib/teacher-board'

const pill = (current: boolean) =>
  `inline-flex min-h-11 max-w-full items-center rounded-2xl px-4 py-1.5 text-sm font-semibold [overflow-wrap:anywhere] ${
    current ? 'bg-ink text-surface' : 'bg-surface text-ink shadow-[inset_0_0_0_1.5px_var(--ink)] hover:bg-surface-container'
  }`

// The two rows of pills on a team's board (0046): the teams doing the same
// class project, and this team's other projects. Shared with the public demo.
export function TeamBoardNav({
  projectId,
  sameProject,
  sameTeam,
  boardHref,
}: {
  projectId: string
  sameProject: TeamProjectRow[]
  sameTeam: TeamProjectRow[]
  boardHref: (projectId: string) => string
}) {
  const t = useTranslations('teacherBoard')
  const row = (label: string, rows: TeamProjectRow[], text: (r: TeamProjectRow) => string) => (
    <nav aria-label={label} className="flex flex-col gap-1.5">
      <p className="px-0.5 font-meta text-xs leading-6 font-bold tracking-[0.04em] text-accent-text">{label}</p>
      <ul className="flex flex-wrap gap-2">
        {rows.map((r) => (
          <li key={r.project_id} className="min-w-0">
            <Link href={boardHref(r.project_id)} aria-current={r.project_id === projectId ? 'page' : undefined} className={pill(r.project_id === projectId)}>
              {text(r)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
  return (
    <>
      {sameProject.length > 1 && row(t('sameProject'), sameProject, (r) => r.team_name ?? t('team', { number: r.team_no }))}
      {sameTeam.length > 1 && row(t('sameTeam'), sameTeam, (r) => r.project_title)}
    </>
  )
}
