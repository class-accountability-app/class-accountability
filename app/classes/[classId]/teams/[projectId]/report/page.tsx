import type { Metadata } from 'next'
import Link from 'next/link'
import { cache } from 'react'
import { notFound, redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { createPageClient } from '@/lib/supabase/server'
import type { ProjectReport } from '@/lib/project-report'
import type { TeamBoard } from '@/lib/teacher-board'
import { secondaryButtonClass } from '@/components/buttons'
import { PrintButton } from '@/components/print-button'
import { ProjectReportView } from '@/components/teacher/project-report-view'

type Params = Promise<{ classId: string; projectId: string }>

// Both functions answer only the class's organizer (null for anyone else).
// cache(): the title and the page share one round trip.
const load = cache(async (projectId: string) => {
  const supabase = await createPageClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { user: null, board: null, report: null }
  const [{ data: board }, { data: report }] = await Promise.all([
    supabase.rpc('organizer_team_board', { p_project: projectId }),
    supabase.rpc('organizer_project_report', { p_project: projectId }),
  ])
  return { user, board: board as TeamBoard | null, report: report as ProjectReport | null }
})

// The title names the file in Chrome's "Save as PDF".
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { projectId } = await params
  const [{ board }, t] = await Promise.all([load(projectId), getTranslations('teacherBoard')])
  if (!board) return {}
  return { title: { absolute: `${board.project.title} — ${board.team.name ?? t('team', { number: board.team.team_no })}` } }
}

// The end-of-project report (0061): one page the teacher prints or saves as a
// PDF, for a finished project (or a running one, "as of" today). Built only
// from what the read-only board already shows, plus the day each task was
// done and per-member counts made in the database. No writing, memos, 声かけ,
// votes, meeting notes, emails or ids.
export default async function ProjectReportPage({ params }: { params: Params }) {
  const { classId, projectId } = await params
  const [{ user, board, report }, t] = await Promise.all([load(projectId), getTranslations('teacherReport')])
  if (!user) redirect('/login')
  // The project must belong to the class in the URL.
  if (!board || !report || report.class_id !== classId) notFound()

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

        <ProjectReportView board={board} report={report} />
      </div>
    </div>
  )
}
