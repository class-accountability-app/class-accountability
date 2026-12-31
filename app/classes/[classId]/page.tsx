import Link from 'next/link'
import { TeamSummary } from '@/components/teacher/team-summary'
import { TeamManager } from '@/components/teacher/team-manager'
import { TeamSizeSetting } from '@/components/teacher/team-size-setting'
import { ClassPlanCard } from '@/components/teacher/class-plan-card'
import { isTeamFull } from '@/lib/team-size'
import { loadTeamLimitInfo } from './team-limit'
import { loadClassPlan } from './class-plan'
import { cardPaymentsEnabled } from '@/lib/stripe-checkout'
import { AnnouncementManager, type Announcement } from '@/components/teacher/announcement-manager'
import { MilestoneManager, type MilestoneStatus } from '@/components/teacher/milestone-manager'
import { ClassAnnouncements } from '@/components/class-announcements'
import { groupRoster, type RosterRow } from '@/lib/organizer'
import { ClassProjectList } from '@/components/teacher/class-project-list'
import { rowsFromTasks } from '@/lib/class-project'
import { redirect } from 'next/navigation'
import { primaryButtonClass, secondaryButtonClass } from '@/components/buttons'
import { getLocale, getTranslations } from 'next-intl/server'
import type { Locale } from '@/i18n/config'
import { formatDate } from '@/lib/date'
import { createClient } from '@/lib/supabase/server'
import { RequestJoinButton } from './request-join-button'
import { InviteForm } from './invite-form'
import { InvitationActions } from './invitation-actions'
import { LeavePodButton } from './leave-pod-button'
import { EmptyState } from '@/components/empty-state'
import { InviteCard } from './invite-card'
import { appOrigin } from '@/lib/app-origin'
import { groupedCode, joinUrl, shortJoinUrl } from '@/lib/join-link'
import { qrSvg } from '@/lib/qr'
import { nextStep } from '@/lib/next-step'
import { NextStepCard } from '@/components/next-step-card'
import { RuleSnap } from '@/components/rule-snap'
import { InviteDisclosure } from './invite-disclosure'
import { loadTeamInvite } from '@/app/team/load'
import { TeamInviteCard } from '@/components/team/team-invite-card'
import { TEAM_INVITE_ID, inviteFirst } from '@/lib/team-invite'
import { ClassSettings } from '@/components/teacher/class-settings'
import { LeaveClass } from './leave-class'
import { loadClosedClasses } from '../closed'
import { pageTitle } from '@/lib/page-title'

export const generateMetadata = () => pageTitle('class')


type ClassProjectRow = { id: string; title: string; deadline: string | null; checkin_every_days: number; tasks: unknown }
type PodMember = { pairing_id: string; user_id: string; profiles: { display_name: string } | null }
type Invitation = {
  id: string
  pod_id: string
  inviter_id: string
  invitee_id: string
  kind: 'invite' | 'request'
}

// A class page (screen 06; labels made explicit 2026-11-15): for a student,
// 「チームのボードを開く」 at the top (the one way to the board), 次にやること,
// announcements, invitations to me, あなたのチーム (invite a classmate, answer
// requests, leave: each button says what it does, with a line under it saying
// what happens next; under it the team's own code and QR, as on the board),
// このクラスに人を招く (the CLASS link and QR, not the
// team) and, while I have no team, the other teams to ask to join. Two
// columns from 1024px. The organizer branch is above.
export default async function ClassPodsPage({
  params,
  searchParams,
}: {
  params: Promise<{ classId: string }>
  searchParams: Promise<{ paid?: string }>
}) {
  const { classId } = await params
  // Back from Stripe Checkout (0058): the Plan card says the payment is being
  // confirmed until the webhook has added the plan.
  const paidReturn = (await searchParams).paid === '1'
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  const { data: cls } = await supabase
    .from('classes')
    .select('id, name, university, term, join_code')
    .eq('id', classId)
    .single()

  if (!cls) {
    redirect('/classes')
  }

  const [t, tCommon] = await Promise.all([getTranslations('pods'), getTranslations('common')])
  const unknown = tCommon('unknownPerson')

  const { data: membership } = await supabase
    .from('class_memberships')
    .select('status, role')
    .eq('class_id', classId)
    .eq('user_id', user.id)
    .maybeSingle()

  // Only members (and the creator) can see a class (0013); joining happens
  // only with the code, at /join/{code}.
  if (!membership) {
    redirect('/classes')
  }

  // 0053: the class's team size limit (6 until the migration adds it).
  // 0064: whether the class is closed (`stored` false before the migration:
  // no leaving, settings or closing yet).
  const [teamLimit, closedClasses] = await Promise.all([loadTeamLimitInfo(supabase, classId), loadClosedClasses(supabase)])
  const closed = closedClasses.closed.has(classId)

  const url = joinUrl(await appOrigin(), cls.join_code)
  const shortUrl = shortJoinUrl(url)
  const svg = await qrSvg(url)
  const inviteCard = (
    <InviteCard
      url={url}
      shortUrl={shortUrl}
      code={cls.join_code}
      groupedCode={groupedCode(cls.join_code)}
      classTitle={cls.name}
      qrSvg={svg}
      renewClassId={membership.role === 'organizer' ? classId : undefined}
    />
  )

  // The organizer (0015) shares the link and QR and sees how many students
  // have joined. Since 0036 they also see students' names and teams and run
  // the teams (チームの管理, お知らせ); never progress, tasks or text.
  if (membership.role === 'organizer') {
    const [
      { data: byCode },
      { data: classProjects },
      { data: rosterRows, error: rosterError },
      { data: announcementRows },
      { data: milestoneRows, error: milestoneError },
      { data: creator },
      plan,
    ] = await Promise.all([
      supabase.rpc('class_by_join_code', { code: cls.join_code }).maybeSingle<{ member_count: number }>(),
      // 0045: the class's list of projects, oldest first.
      supabase
        .from('class_projects')
        .select('id, title, deadline, checkin_every_days, tasks')
        .eq('class_id', classId)
        .order('created_at')
        .order('id'),
      // 0036: names and teams for the organizer (errors before that migration).
      supabase.rpc('class_roster', { p_class: classId }),
      supabase
        .from('class_announcements')
        .select('id, body, created_at')
        .eq('class_id', classId)
        .order('created_at', { ascending: false })
        .limit(20),
      // 0038: milestones with how many teams reached each (errors before it).
      supabase.rpc('class_milestone_status', { p_class: classId }),
      // 0015: only approved accounts create classes; they may make any number.
      supabase.from('profiles').select('can_create_classes').eq('id', user.id).maybeSingle(),
      // 0057: this semester's plan (null before the migration: no card).
      loadClassPlan(supabase, classId),
    ])
    const tTeacher = await getTranslations('teacher')
    const locale = (await getLocale()) as Locale
    const hasTools = !rosterError && !!rosterRows
    // Nobody to announce anything to yet: inviting students is the main button.
    const inviteFirst = !closed && Number(byCode?.member_count ?? 0) === 0
    // Screen D of the 2026-11-06 design: the class name big, then the team
    // summary with the class project on the left and the tools on the right
    // from 1024px. Phones get one column in the same order.
    return (
      <div className="flex flex-1 flex-col px-4 py-7 sm:px-6">
        <div className="mx-auto flex w-full max-w-md flex-col gap-7 md:max-w-xl lg:max-w-6xl">
          <header className="flex flex-wrap items-end justify-between gap-5 px-0.5">
            <div className="min-w-0">
              <p className="font-meta text-[13px] leading-7 text-muted">
                {cls.term} · {tTeacher('organizerRole')}
              </p>
              <h1 className="font-heading text-[28px] leading-tight font-light text-ink [overflow-wrap:anywhere] lg:text-[36px]">
                {tTeacher('classKicker')}
                <br />
                <span className="font-bold">{cls.name}</span>
              </h1>
              <p className="pt-1 font-meta text-sm leading-7 text-ink">
                {t('studentCount', { count: Number(byCode?.member_count ?? 0) })}
              </p>
              <p className="text-sm leading-[1.8] text-muted">{t('organizerNote')}</p>
              {/* The settings are the last thing on a long page. */}
              {closedClasses.stored && hasTools && (
                <a href="#class-settings" className="inline-flex min-h-11 items-center text-sm font-semibold text-accent-text underline underline-offset-4">
                  {tTeacher('settingsLink')}
                </a>
              )}
            </div>
            <div className="flex flex-wrap gap-3">
              {/* With one class the クラス tab opens it directly, so the
                  create form on /classes needs a way in from here. */}
              {creator?.can_create_classes && (
                <Link href="/classes#create-class" className={secondaryButtonClass}>
                  ＋ {tTeacher('newClass')}
                </Link>
              )}
              {!closed && (
                <a href="#invite" className={inviteFirst ? primaryButtonClass : secondaryButtonClass}>
                  {tTeacher('inviteLink')}
                </a>
              )}
              {hasTools && (
                <a href="#announcements" className={inviteFirst ? secondaryButtonClass : primaryButtonClass}>
                  {tTeacher('announceLink')}
                </a>
              )}
            </div>
          </header>
          <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
            <div className="flex min-w-0 flex-col gap-7">
              <TeamSummary classId={classId} />
              <ClassProjectList
                classId={classId}
                projects={((classProjects as ClassProjectRow[] | null) ?? []).map((p) => ({
                  id: p.id,
                  title: p.title,
                  deadline: p.deadline ?? '',
                  deadlineLabel: p.deadline ? formatDate(p.deadline, locale) : null,
                  every: String(p.checkin_every_days),
                  tasks: rowsFromTasks(p.tasks),
                }))}
              />
            </div>
            <aside aria-label={tTeacher('manageLabel')} className="flex min-w-0 flex-col gap-7">
              {plan && !closed && (
                <ClassPlanCard
                  classId={classId}
                  className={cls.name}
                  status={plan}
                  termLabel={`${formatDate(plan.term_start, locale)} – ${formatDate(plan.term_end, locale)}`}
                  coveredUntilLabel={plan.covered_until ? formatDate(plan.covered_until, locale) : null}
                  cardEnabled={cardPaymentsEnabled()}
                  paidReturn={paidReturn}
                />
              )}
              {hasTools && (
                <>
                  {teamLimit.stored && (
                    <TeamSizeSetting
                      classId={classId}
                      limit={teamLimit.limit}
                      overCount={
                        groupRoster(rosterRows as RosterRow[]).teams.filter((team) => team.members.length > teamLimit.limit).length
                      }
                    />
                  )}
                  <TeamManager classId={classId} roster={rosterRows as RosterRow[]} limit={teamLimit.limit} />
                  <div id="announcements" className="scroll-mt-4">
                    <AnnouncementManager classId={classId} announcements={(announcementRows as Announcement[] | null) ?? []} />
                  </div>
                </>
              )}
              {!milestoneError && milestoneRows && (
                <MilestoneManager classId={classId} milestones={milestoneRows as MilestoneStatus[]} />
              )}
              {!closed && (
                <div id="invite" className="scroll-mt-4">
                  {inviteCard}
                </div>
              )}
              {closedClasses.stored && hasTools && (
                <ClassSettings
                  classId={classId}
                  details={{ name: cls.name, university: cls.university, term: cls.term }}
                  students={(rosterRows as RosterRow[]).map((r) => ({ id: r.user_id, name: r.display_name }))}
                  closed={closed}
                />
              )}
            </aside>
          </div>
        </div>
      </div>
    )
  }

  const { data: pods } = await supabase
    .from('pairings')
    .select('id')
    .eq('class_id', classId)
    .eq('status', 'active')
    .order('created_at')

  const podIds = pods?.map((p) => p.id) ?? []

  const [{ data: members }, { data: classmates }, { data: invitations }] = await Promise.all([
    podIds.length > 0
      ? supabase
          .from('pairing_members')
          .select('pairing_id, user_id, profiles(display_name)')
          .in('pairing_id', podIds)
      : Promise.resolve({ data: [] as PodMember[] }),
    // Classmates to invite: students only (RLS already hides the organizer).
    supabase
      .from('class_memberships')
      .select('user_id, profiles(display_name)')
      .eq('class_id', classId)
      .eq('role', 'student'),
    supabase
      .from('pod_invitations')
      .select('id, pod_id, inviter_id, invitee_id, kind')
      .eq('class_id', classId)
      .eq('status', 'pending'),
  ])

  const membersByPod = new Map<string, PodMember[]>()
  for (const m of (members as PodMember[] | null) ?? []) {
    const list = membersByPod.get(m.pairing_id) ?? []
    list.push(m)
    membersByPod.set(m.pairing_id, list)
  }

  const myPodIds = new Set(
    ((members as PodMember[] | null) ?? [])
      .filter((m) => m.user_id === user.id)
      .map((m) => m.pairing_id)
  )

  const invitationList = (invitations as Invitation[] | null) ?? []
  const invitesToMe = invitationList.filter(
    (i) => i.kind === 'invite' && i.invitee_id === user.id
  )
  const myPendingRequestPodIds = new Set(
    invitationList
      .filter((i) => i.kind === 'request' && i.invitee_id === user.id)
      .map((i) => i.pod_id)
  )
  const myPendingInvitePairs = new Set(
    invitationList
      .filter((i) => i.kind === 'invite' && i.inviter_id === user.id)
      .map((i) => `${i.pod_id}:${i.invitee_id}`)
  )

  const classmateNames = new Map<string, string>(
    (classmates ?? []).map((c) => [
      c.user_id,
      (c.profiles as unknown as { display_name: string } | null)?.display_name ?? unknown,
    ])
  )

  const myPods = podIds.filter((id) => myPodIds.has(id))
  const otherPods = podIds.filter((id) => !myPodIds.has(id))

  // One pod per class (0012): anyone already in a pod here can't be invited.
  const inAPod = new Set(((members as PodMember[] | null) ?? []).map((m) => m.user_id))

  function memberNames(podId: string) {
    return (membersByPod.get(podId) ?? [])
      .map((m) => m.profiles?.display_name ?? unknown)
      .join(tCommon('listSeparator'))
  }

  function memberCount(podId: string) {
    return t('memberCount', { count: (membersByPod.get(podId) ?? []).length, max: teamLimit.limit })
  }

  const myPodId = myPods[0] ?? null
  // Project first: whether my team here has started its project.
  const { data: myProject } = myPodId
    ? await supabase.from('projects').select('id').eq('pairing_id', myPodId).eq('status', 'active').limit(1).maybeSingle()
    : { data: null }
  const myPodSize = myPodId ? (membersByPod.get(myPodId) ?? []).length : null
  // チームに招待する (0028): my team's code and QR, here as well as on the
  // board, while there is room. Null (card hidden) if the code can't be read.
  // Hidden in a closed class (0064): a code would fail for anyone new.
  const teamInvite = !closed && myPodId && myPodSize !== null && !isTeamFull(myPodSize, teamLimit.limit) ? await loadTeamInvite(supabase, myPodId) : null
  const step = nextStep({
    classes: [
      {
        id: cls.id,
        name: cls.name,
        organizer: false,
        podSize: myPodSize,
        invited: invitesToMe.length > 0,
        project: myProject ? 'started' : 'none',
      },
    ],
  })

  const sectionHead = (id: string, heading: string, why: string, action?: React.ReactNode) => (
    <div className="-mb-7 flex items-start justify-between gap-3 px-0.5">
      <div className="min-w-0">
        <h2 id={id} className="font-heading text-[17px] leading-7 font-bold text-ink">
          {heading}
        </h2>
        <p className="text-[13px] leading-7 text-muted">{why}</p>
      </div>
      {action}
    </div>
  )

  // Soft pastel (2026-11-06): the class name big under a light クラス line,
  // the board one tap away, my team on Penna, an invitation to me on Hudson;
  // from 1024px my team on the left, inviting and other teams on the right.
  const tTeacher = await getTranslations('teacher')
  return (
      <div className="flex flex-1 flex-col px-4 py-7 sm:px-6 lg:pb-14">
        <div className="mx-auto grid w-full max-w-md gap-7 md:max-w-xl lg:max-w-6xl lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-x-8">
          <header className="flex flex-wrap items-end justify-between gap-x-5 gap-y-3 px-0.5 lg:col-span-2">
            <div className="min-w-0">
              <p className="font-meta text-[13px] leading-7 text-muted">{cls.term}</p>
              <h1 className="font-heading text-[28px] leading-tight font-light text-ink [overflow-wrap:anywhere] lg:text-[36px]">
                {tTeacher('classKicker')}
                <br />
                <span className="font-bold">{cls.name}</span>
              </h1>
            </div>
            {myPods.length > 0 && (
              <Link href={`/classes/${classId}/project`} className={primaryButtonClass}>
                {t('openTeamBoard')}
              </Link>
            )}
          </header>

          <div className="min-w-0 empty:hidden lg:col-span-2">
            {/* Nothing to push in a closed class (0064). The team's code and QR are on this page: no trip to the board. */}
            {!closed && <NextStepCard step={step} inviteHref={teamInvite ? `#${TEAM_INVITE_ID}` : undefined} />}
          </div>

          <div className="min-w-0 lg:col-span-2 empty:hidden">
            <ClassAnnouncements classId={classId} />
          </div>

          {invitesToMe.length > 0 && (
            <section
              id="invitations"
              aria-labelledby="invitations-heading"
              className="flex scroll-mt-4 flex-col gap-7 lg:col-span-2"
            >
              <h2 id="invitations-heading" className="-mb-7 px-0.5 font-heading text-[17px] leading-7 font-bold text-ink">
                {t('invitationsHeading')}
              </h2>
              <ul className="flex flex-col gap-7">
                {invitesToMe.map((inv) => (
                  <li key={inv.id} className="rule-card tint-hudson flex flex-wrap items-center justify-between gap-x-3 px-5 py-5">
                    <RuleSnap>
                      <span className="text-sm leading-7 text-ink">
                        {t('invitedTo', { members: memberNames(inv.pod_id) || t('emptyPod') })}
                      </span>
                    </RuleSnap>
                    <RuleSnap>
                      <InvitationActions invitationId={inv.id} kind="invite" />
                    </RuleSnap>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="flex min-w-0 flex-col gap-7">
            <section aria-labelledby="pod-heading" className="flex flex-col gap-7">
              {sectionHead('pod-heading', t('yourPod'), t('yourPodWhy', { max: teamLimit.limit }))}
              {myPods.length === 0 ? (
                // 次にやること above already offers チームを作る; no second one here.
                <EmptyState illustration="pod" title={t('notInPodTitle')} headingLevel="h3" body={t('notInPod', { max: teamLimit.limit })} ruled />
              ) : (
                myPods.map((podId) => {
                  const podMembers = membersByPod.get(podId) ?? []
                  const isFull = isTeamFull(podMembers.length, teamLimit.limit)
                  const memberIds = new Set(podMembers.map((m) => m.user_id))
                  const eligibleClassmates = [...classmateNames.entries()]
                    .filter(
                      ([id]) =>
                        id !== user.id &&
                        !memberIds.has(id) &&
                        !inAPod.has(id) &&
                        !myPendingInvitePairs.has(`${podId}:${id}`)
                    )
                    .map(([id, displayName]) => ({ id, displayName }))
                  const incomingRequests = invitationList.filter((i) => i.kind === 'request' && i.pod_id === podId)

                  return (
                    <div key={podId} className="flex flex-col gap-7">
                      <div className="rule-card tint-penna flex flex-col px-5 py-5">
                        <span className="text-[17px] leading-7 font-bold text-ink [overflow-wrap:anywhere]">
                          {memberNames(podId)}
                        </span>
                        <span className="font-meta text-[13px] leading-7 text-ink">{memberCount(podId)}</span>

                        {incomingRequests.length > 0 && (
                          <RuleSnap>
                            <div className="mt-3 flex flex-col gap-2 border-t border-ink/15 pt-3">
                              <span className="text-xs font-medium text-muted">{t('requestsHeading')}</span>
                              {incomingRequests.map((req) => (
                                <div key={req.id} className="flex flex-wrap items-center justify-between gap-3">
                                  <span className="text-sm text-ink">{classmateNames.get(req.invitee_id) ?? unknown}</span>
                                  <InvitationActions invitationId={req.id} kind="request" />
                                </div>
                              ))}
                            </div>
                          </RuleSnap>
                        )}

                        <RuleSnap>
                          <div className="mt-3 flex flex-col gap-3">
                            {isFull ? (
                              <p className="text-[13px] text-ink">{t('podFull')}</p>
                            ) : (
                              <InviteForm podId={podId} eligibleClassmates={eligibleClassmates} />
                            )}
                            <LeavePodButton classId={classId} podId={podId} />
                          </div>
                        </RuleSnap>
                      </div>
                      {teamInvite && podId === myPodId && (
                        <TeamInviteCard
                          podId={podId}
                          classId={classId}
                          url={teamInvite.url}
                          shortUrl={teamInvite.shortUrl}
                          grouped={teamInvite.grouped}
                          qrSvg={teamInvite.svg}
                          className={cls.name}
                          small={inviteFirst(podMembers.length)}
                        />
                      )}
                    </div>
                  )
                })
              )}
            </section>
          </div>

          <aside aria-label={t('inviteHeading')} className="flex min-w-0 flex-col gap-7">
            {!closed && (
            <section id="invite" aria-labelledby="invite-heading" className="flex scroll-mt-4 flex-col">
              <div className="px-0.5">
                <h2 id="invite-heading" className="font-heading text-[17px] leading-7 font-bold text-ink">
                  {t('inviteHeading')}
                </h2>
                <p className="text-[13px] leading-7 text-muted">{t('inviteWhy')}</p>
                {myPods.length > 0 && <p className="text-[13px] leading-7 text-muted">{t('inviteNotTeam')}</p>}
              </div>
              <InviteDisclosure label={t('showLinkQr')}>{inviteCard}</InviteDisclosure>
            </section>
            )}

            {/* Asking to join another pod only makes sense while you have none. */}
            {myPods.length === 0 && (
              <section id="other-pods" aria-labelledby="other-pods-heading" className="flex scroll-mt-4 flex-col gap-7">
                <h2 id="other-pods-heading" className="-mb-7 px-0.5 font-heading text-[17px] leading-7 font-bold text-ink">
                  {t('otherPods')}
                </h2>
                {otherPods.length === 0 ? (
                  <p className="px-0.5 text-sm leading-7 text-muted">{t('noOtherPods')}</p>
                ) : (
                  <ul className="flex flex-col gap-7">
                    {otherPods.map((podId) => {
                      const podMembers = membersByPod.get(podId) ?? []
                      const isFull = isTeamFull(podMembers.length, teamLimit.limit)
                      const alreadyRequested = myPendingRequestPodIds.has(podId)

                      return (
                        <li key={podId} className="rule-card flex flex-wrap items-center justify-between gap-x-3 px-5 py-5">
                          <div className="flex min-w-0 flex-col">
                            <span className="text-sm leading-7 text-ink">{memberNames(podId) || t('emptyPod')}</span>
                            <span className="font-meta text-xs leading-7 text-muted">{memberCount(podId)}</span>
                          </div>
                          {isFull ? (
                            <span className="text-[13px] leading-7 font-semibold text-ink">{t('full', { max: teamLimit.limit })}</span>
                          ) : alreadyRequested ? (
                            <span className="text-[13px] leading-7 font-semibold text-ink">{t('requested')}</span>
                          ) : (
                            <RequestJoinButton podId={podId} />
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </section>
            )}

            {closedClasses.stored && (
              <LeaveClass classId={classId} name={cls.name} team={myPodSize === null ? 'none' : myPodSize === 1 ? 'alone' : 'stays'} />
            )}
          </aside>
        </div>
      </div>
  )
}
