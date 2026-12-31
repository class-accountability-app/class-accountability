import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { createClient } from '@/lib/supabase/server'
import { otherProjects, otherTeams, type TeamBoard, type TeamProjectRow } from '@/lib/teacher-board'
import { TeamBoardView } from '@/components/teacher/team-board-view'
import { secondaryButtonClass } from '@/components/buttons'
import { pageTitle } from '@/lib/page-title'

export const generateMetadata = () => pageTitle('teamBoard')

const pill = (current: boolean) =>
  `inline-flex min-h-11 max-w-full items-center rounded-2xl px-4 py-1.5 text-sm font-semibold [overflow-wrap:anywhere] ${
    current ? 'bg-ink text-surface' : 'bg-surface text-ink shadow-[inset_0_0_0_1.5px_var(--ink)] hover:bg-surface-container'
  }`

// The teacher's read-only view of one team's project (0046, several projects
// at once, step 3). Everything comes from organizer_team_board(), which
// answers only the class's organizer and holds no writing, memo, 声かけ or
// email; there is nothing on this page to change. The two rows of pills move
// between teams doing the same class project and between this team's projects.
export default async function TeacherTeamBoard({ params }: { params: Promise<{ classId: string; projectId: string }> }) {
  const { classId, projectId } = await params
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const [{ data: boardData }, { data: teamRows }, t] = await Promise.all([
    supabase.rpc('organizer_team_board', { p_project: projectId }),
    supabase.rpc('organizer_class_teams', { p_class: classId }),
    getTranslations('teacherBoard'),
  ])
  const board = boardData as TeamBoard | null
  if (!board) notFound()

  const rows = (teamRows as TeamProjectRow[] | null) ?? []
  // The project must belong to this class (the URL's class is only a path).
  const here = rows.find((r) => r.project_id === projectId)
  if (!here && board.project.status === 'active') notFound()
  const sameProject = here ? otherTeams(rows, here) : []
  const sameTeam = here ? otherProjects(rows, here) : []

  const teamLabel = (name: string | null, no: number) => name ?? t('team', { number: no })

  return (
    <div className="flex flex-1 flex-col px-4 py-7 sm:px-6">
      <div className="mx-auto flex w-full max-w-md flex-col gap-7 md:max-w-xl lg:max-w-5xl">
        <Link
          href={`/classes/${classId}`}
          className="-mb-2 -ml-2 inline-flex min-h-11 items-center self-start rounded-full px-2 text-sm font-semibold text-ink hover:bg-surface-container"
        >
          {t('back')}
        </Link>
        <TeamBoardView
          board={board}
          // 0061: the printable report (figures this page already shows).
          action={
            <Link href={`/classes/${classId}/teams/${projectId}/report`} className={`${secondaryButtonClass} mt-3 self-start`}>
              {t('report')}
            </Link>
          }
          nav={
            <>
              {sameProject.length > 1 && (
                <nav aria-label={t('sameProject')} className="flex flex-col gap-1.5">
                  <p className="px-0.5 font-meta text-xs leading-6 font-bold tracking-[0.04em] text-accent-text">{t('sameProject')}</p>
                  <ul className="flex flex-wrap gap-2">
                    {sameProject.map((r) => (
                      <li key={r.project_id} className="min-w-0">
                        <Link
                          href={`/classes/${classId}/teams/${r.project_id}`}
                          aria-current={r.project_id === projectId ? 'page' : undefined}
                          className={pill(r.project_id === projectId)}
                        >
                          {teamLabel(r.team_name, r.team_no)}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </nav>
              )}
              {sameTeam.length > 1 && (
                <nav aria-label={t('sameTeam')} className="flex flex-col gap-1.5">
                  <p className="px-0.5 font-meta text-xs leading-6 font-bold tracking-[0.04em] text-accent-text">{t('sameTeam')}</p>
                  <ul className="flex flex-wrap gap-2">
                    {sameTeam.map((r) => (
                      <li key={r.project_id} className="min-w-0">
                        <Link
                          href={`/classes/${classId}/teams/${r.project_id}`}
                          aria-current={r.project_id === projectId ? 'page' : undefined}
                          className={pill(r.project_id === projectId)}
                        >
                          {r.project_title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </nav>
              )}
            </>
          }
        />
      </div>
    </div>
  )
}
