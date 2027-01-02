import type { ReactNode } from 'react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import type { Locale } from '@/i18n/config'
import type { ClassDetails } from '@/lib/class-details'
import type { ClassPlanStatus } from '@/lib/class-plan'
import { formatClock, formatDate } from '@/lib/date'
import { groupRoster, tellApart, type RosterRow } from '@/lib/organizer'
import { primaryButtonClass, secondaryButtonClass } from '@/components/buttons'
import { AnnouncementManager, type Announcement } from './announcement-manager'
import { ClassPlanCard } from './class-plan-card'
import { ClassProjectList, type ClassProjectItem } from './class-project-list'
import { ClassSettings } from './class-settings'
import { MilestoneManager, type MilestoneStatus } from './milestone-manager'
import { TeamManager } from './team-manager'
import { TeamSizeSetting } from './team-size-setting'

// The teacher's class page, drawn by the class page itself and by the public
// demo (/teachers/demo), so the demo always shows the real screen. It only
// lays out what it is given; the tools save through teacher-actions.tsx.
//
// Screen D of the 2026-11-06 design: the class name big, then the team
// summary with the class project on the left and the tools on the right from
// 1024px. Phones get one column in the same order.
export function TeacherClassView({
  classId,
  details,
  studentCount,
  closed,
  canSettle,
  canDelete,
  newClassHref,
  summary,
  projects,
  plan,
  cardEnabled,
  paidReturn,
  roster,
  teamLimit,
  announcements,
  milestones,
  invite,
}: {
  classId: string
  details: ClassDetails
  studentCount: number
  closed: boolean
  // 0064: the settings, and closing the class.
  canSettle: boolean
  canDelete?: boolean
  newClassHref: string | null
  summary: ReactNode
  projects: ClassProjectItem[]
  plan: ClassPlanStatus | null
  cardEnabled: boolean
  paidReturn: boolean
  // Null when it can't be read: then no tools either.
  roster: RosterRow[] | null
  teamLimit: { limit: number; stored: boolean }
  announcements: Announcement[]
  milestones: MilestoneStatus[] | null
  invite: ReactNode
}) {
  const t = useTranslations('pods')
  const tTeacher = useTranslations('teacher')
  const locale = useLocale() as Locale
  // Nobody to announce anything to yet: inviting students is the main button.
  const inviteFirst = !closed && studentCount === 0
  const tOrganizer = useTranslations('organizer')
  const people = tellApart(roster ?? [], (r) =>
    tOrganizer('sameName', {
      name: r.display_name,
      team: r.pod_id === null ? tOrganizer('sameNameNoTeam') : (r.team_name ?? tOrganizer('teamNo', { n: r.team_no ?? 0 })),
      joined: `${formatDate(r.joined_at, locale)} ${formatClock(r.joined_at, locale)}`,
    })
  )
  return (
    <div className="flex flex-1 flex-col px-4 py-7 sm:px-6">
      <div className="mx-auto flex w-full max-w-md flex-col gap-7 md:max-w-xl lg:max-w-6xl">
        <header className="flex flex-wrap items-end justify-between gap-5 px-0.5">
          <div className="min-w-0">
            <p className="font-meta text-[13px] leading-7 text-muted">
              {details.term} · {tTeacher('organizerRole')}
            </p>
            <h1 className="font-heading text-[28px] leading-tight font-light text-ink [overflow-wrap:anywhere] lg:text-[36px]">
              {tTeacher('classKicker')}
              <br />
              <span className="font-bold">{details.name}</span>
            </h1>
            <p className="pt-1 font-meta text-sm leading-7 text-ink">{t('studentCount', { count: studentCount })}</p>
            <p className="text-sm leading-[1.8] text-muted">{t('organizerNote')}</p>
            {/* The settings are the last thing on a long page. */}
            {canSettle && roster && (
              <a href="#class-settings" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent-text underline underline-offset-4">
                {tTeacher('settingsLink')}
              </a>
            )}
          </div>
          <div className="flex flex-wrap gap-3">
            {/* With one class the クラス tab opens it directly, so the
                create form on /classes needs a way in from here. */}
            {newClassHref && (
              <Link href={newClassHref} className={secondaryButtonClass}>
                ＋ {tTeacher('newClass')}
              </Link>
            )}
            {!closed && (
              <a href="#invite" className={inviteFirst ? primaryButtonClass : secondaryButtonClass}>
                {tTeacher('inviteLink')}
              </a>
            )}
            {roster && (
              <a href="#announcements" className={inviteFirst ? secondaryButtonClass : primaryButtonClass}>
                {tTeacher('announceLink')}
              </a>
            )}
          </div>
        </header>
        <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
          <div className="flex min-w-0 flex-col gap-7">
            {summary}
            <ClassProjectList classId={classId} projects={projects} />
          </div>
          <aside aria-label={tTeacher('manageLabel')} className="flex min-w-0 flex-col gap-7">
            {plan && !closed && (
              <div id="class-plan" className="scroll-mt-4">
                <ClassPlanCard
                  classId={classId}
                  className={details.name}
                  status={plan}
                  termLabel={`${formatDate(plan.term_start, locale)} – ${formatDate(plan.term_end, locale)}`}
                  coveredUntilLabel={plan.covered_until ? formatDate(plan.covered_until, locale) : null}
                  cardEnabled={cardEnabled}
                  paidReturn={paidReturn}
                />
              </div>
            )}
            {roster && (
              <>
                {teamLimit.stored && (
                  <TeamSizeSetting
                    classId={classId}
                    limit={teamLimit.limit}
                    overCount={groupRoster(roster).teams.filter((team) => team.members.length > teamLimit.limit).length}
                  />
                )}
                <TeamManager classId={classId} roster={people} limit={teamLimit.limit} />
                <div id="announcements" className="scroll-mt-4">
                  <AnnouncementManager classId={classId} announcements={announcements} />
                </div>
              </>
            )}
            {milestones && <MilestoneManager classId={classId} milestones={milestones} />}
            {!closed && (
              <div id="invite" className="scroll-mt-4">
                {invite}
              </div>
            )}
            {canSettle && roster && (
              <ClassSettings
                classId={classId}
                details={details}
                students={people.map((r) => ({ id: r.user_id, name: r.display_name }))}
                closed={closed}
                canDelete={canDelete}
              />
            )}
          </aside>
        </div>
      </div>
    </div>
  )
}
