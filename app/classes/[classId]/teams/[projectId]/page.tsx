import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { createPageClient } from '@/lib/supabase/server'
import { otherProjects, otherTeams, type TeamBoard, type TeamProjectRow } from '@/lib/teacher-board'
import { TeamBoardNav } from '@/components/teacher/team-board-nav'
import { TeamBoardView } from '@/components/teacher/team-board-view'
import { secondaryButtonClass } from '@/components/buttons'
import { pageTitle } from '@/lib/page-title'

export const generateMetadata = () => pageTitle('teamBoard')

// The teacher's read-only view of one team's project (0046, several projects
// at once, step 3). Everything comes from organizer_team_board(), which
// answers only the class's organizer and holds no writing, memo, 声かけ or
// email; there is nothing on this page to change. The two rows of pills move
// between teams doing the same class project and between this team's projects.
export default async function TeacherTeamBoard({ params }: { params: Promise<{ classId: string; projectId: string }> }) {
  const { classId, projectId } = await params
  const supabase = await createPageClient()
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
            <TeamBoardNav
              projectId={projectId}
              sameProject={sameProject}
              sameTeam={sameTeam}
              boardHref={(id) => `/classes/${classId}/teams/${id}`}
            />
          }
        />
      </div>
    </div>
  )
}
