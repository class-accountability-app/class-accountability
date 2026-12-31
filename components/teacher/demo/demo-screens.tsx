'use client'

import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import type { Locale } from '@/i18n/config'
import { InviteCard } from '@/app/classes/[classId]/invite-card'
import { rowsFromTasks } from '@/lib/class-project'
import { TEACHER_DEMO_BOARD_PATH, TEACHER_DEMO_PATH, TEACHER_DEMO_REPORT_PATH } from '@/lib/contact'
import { formatDate } from '@/lib/date'
import { DEMO_FIRST_PROJECT, finishedRows, milestoneRows, projectReport, rosterRows, summaryRows, teamBoard, teamProjectRows } from '@/lib/demo-class'
import { groupedCode, joinUrl, shortJoinUrl } from '@/lib/join-link'
import { otherProjects, otherTeams } from '@/lib/teacher-board'
import { teamSummaryCsv } from '@/lib/team-summary'
import { secondaryButtonClass } from '@/components/buttons'
import { PrintButton } from '@/components/print-button'
import { ProjectReportView } from '@/components/teacher/project-report-view'
import { TeacherClassView } from '@/components/teacher/teacher-class-view'
import { TeamBoardNav } from '@/components/teacher/team-board-nav'
import { TeamBoardView } from '@/components/teacher/team-board-view'
import { TeamSummaryView } from '@/components/teacher/team-summary-view'
import { useDemo } from './demo-provider'

// The three screens of the public demo: the class page, one team's board and
// the report. Each is the app's own view, given what lib/demo-class.ts answers
// where the app asks the database. The card payment, 「新しいクラスを作る」 and
// deleting the class are left out: they lead out of the demo.

const boardHref = (id: string) => `${TEACHER_DEMO_BOARD_PATH}?project=${encodeURIComponent(id)}`
const reportHref = (id: string) => `${TEACHER_DEMO_REPORT_PATH}?project=${encodeURIComponent(id)}`

export function DemoClassScreen() {
  const { demo, now, origin, qr } = useDemo()
  const locale = useLocale() as Locale
  const tCsv = useTranslations('teacher.csv')
  const rows = summaryRows(demo, now)
  const roster = rosterRows(demo)
  const url = joinUrl(origin, demo.code)
  return (
    <TeacherClassView
      classId="demo"
      details={demo.details}
      studentCount={demo.students.length}
      closed={demo.closed}
      canSettle
      canDelete={false}
      newClassHref={null}
      summary={
        <TeamSummaryView
          rows={rows}
          roster={roster}
          health={null}
          boards={teamProjectRows(demo)}
          finished={finishedRows(demo)}
          csv={{ href: `data:text/csv;charset=utf-8,${encodeURIComponent(teamSummaryCsv(rows, tCsv))}`, download: 'team-summary.csv' }}
          boardHref={boardHref}
          reportHref={reportHref}
          now={now}
        />
      }
      projects={demo.classProjects.map((p) => ({
        id: p.id,
        title: p.title,
        deadline: p.deadline ?? '',
        deadlineLabel: p.deadline ? formatDate(p.deadline, locale) : null,
        every: String(p.every),
        tasks: rowsFromTasks(p.tasks),
      }))}
      plan={demo.plan}
      cardEnabled={false}
      paidReturn={false}
      roster={roster}
      teamLimit={{ limit: demo.teamLimit, stored: true }}
      announcements={demo.announcements}
      milestones={milestoneRows(demo, now)}
      invite={
        <InviteCard
          url={url}
          shortUrl={shortJoinUrl(url)}
          code={demo.code}
          groupedCode={groupedCode(demo.code)}
          classTitle={demo.details.name}
          qrSvg={qr}
          renewClassId="demo"
        />
      }
    />
  )
}

export function DemoBoardScreen({ projectId = DEMO_FIRST_PROJECT }: { projectId?: string }) {
  const { demo, now } = useDemo()
  const t = useTranslations('teacherBoard')
  const board = teamBoard(demo, projectId)
  if (!board) return <Gone />
  const rows = teamProjectRows(demo)
  const here = rows.find((r) => r.project_id === projectId)
  return (
    <div className="flex flex-1 flex-col px-4 py-7 sm:px-6">
      <div className="mx-auto flex w-full max-w-md flex-col gap-7 md:max-w-xl lg:max-w-5xl">
        <BackToClass />
        <TeamBoardView
          board={board}
          now={now}
          action={
            <Link href={reportHref(projectId)} className={`${secondaryButtonClass} mt-3 self-start`}>
              {t('report')}
            </Link>
          }
          nav={
            <TeamBoardNav
              projectId={projectId}
              sameProject={here ? otherTeams(rows, here) : []}
              sameTeam={here ? otherProjects(rows, here) : []}
              boardHref={boardHref}
            />
          }
        />
      </div>
    </div>
  )
}

export function DemoReportScreen({ projectId = DEMO_FIRST_PROJECT }: { projectId?: string }) {
  const { demo, now } = useDemo()
  const t = useTranslations('teacherReport')
  const board = teamBoard(demo, projectId)
  const report = projectReport(demo, projectId, now)
  if (!board || !report) return <Gone />
  return (
    <div className="flex flex-1 flex-col px-4 pt-7 pb-8 sm:px-6 print:p-0">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-7 print:gap-5">
        <div className="print-hidden flex flex-col gap-2 px-0.5">
          <p className="text-sm leading-7 text-muted">{t('hint')}</p>
          <div className="flex flex-wrap items-center gap-3">
            <PrintButton label={t('print')} />
            <Link href={boardHref(projectId)} className={secondaryButtonClass}>
              {t('back')}
            </Link>
          </div>
        </div>
        <ProjectReportView board={board} report={report} now={now} />
      </div>
    </div>
  )
}

function BackToClass() {
  const t = useTranslations('teacherBoard')
  return (
    <Link
      href={TEACHER_DEMO_PATH}
      className="-mb-2 -ml-2 inline-flex min-h-11 items-center self-start rounded-full px-2 text-sm font-semibold text-ink hover:bg-surface-container"
    >
      {t('back')}
    </Link>
  )
}

// A project that was made in the demo is gone after a reload.
function Gone() {
  const t = useTranslations('forTeachers.demo')
  return (
    <div className="flex flex-1 flex-col px-4 py-7 sm:px-6">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 md:max-w-xl lg:max-w-5xl">
        <h1 className="font-heading text-[28px] leading-tight font-bold text-ink">{t('goneTitle')}</h1>
        <p className="text-sm leading-7 text-ink">{t('goneBody')}</p>
        <BackToClass />
      </div>
    </div>
  )
}
