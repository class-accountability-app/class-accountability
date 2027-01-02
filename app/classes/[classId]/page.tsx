import Link from 'next/link'
import { TeacherClassView } from '@/components/teacher/teacher-class-view'
import { TeamSummary } from '@/components/teacher/team-summary'
import { isTeamFull } from '@/lib/team-size'
import { loadTeamLimitInfo } from './team-limit'
import { loadClassPlan } from './class-plan'
import { planView } from '@/lib/class-plan'
import { cardPaymentsEnabled } from '@/lib/stripe-checkout'
import type { Announcement } from '@/components/teacher/announcement-manager'
import type { MilestoneStatus } from '@/components/teacher/milestone-manager'
import { ClassAnnouncements, loadAnnouncements } from '@/components/class-announcements'
import type { RosterRow } from '@/lib/organizer'
import { rowsFromTasks } from '@/lib/class-project'
import { redirect } from 'next/navigation'
import { primaryButtonClass } from '@/components/buttons'
import { getLocale, getTranslations } from 'next-intl/server'
import type { Locale } from '@/i18n/config'
import { formatDate } from '@/lib/date'
import { createPageClient } from '@/lib/supabase/server'
import { TakeBackButton } from './take-back-button'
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
import { LeaveClass } from './leave-class'
import { loadClosedClasses } from '../closed'
import { pageTitle } from '@/lib/page-title'

export const generateMetadata = () => pageTitle('class')

type ClassProjectRow = { id: string; title: string; deadline: string | null; checkin_every_days: number; tasks: unknown }
type PodMember = { user_id: string; profiles: { display_name: string } | null }
type Pod = { id: string; pairing_members: PodMember[]; projects: { id: string }[] }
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
  const supabase = await createPageClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  // Each `await` is a trip to the database the reader waits for, so what needs
  // no other answer is asked together, here and below, as on the board.
  const [{ data: cls }, { data: membership }, teamLimit, closedClasses, t, tCommon] = await Promise.all([
    supabase.from('classes').select('id, name, university, term, join_code').eq('id', classId).maybeSingle(),
    supabase.from('class_memberships').select('role').eq('class_id', classId).eq('user_id', user.id).maybeSingle(),
    // 0053: the class's team size limit (6 until the migration adds it).
    loadTeamLimitInfo(supabase, classId),
    // 0064: whether the class is closed (`stored` false before the migration:
    // no leaving, settings or closing yet).
    loadClosedClasses(supabase),
    getTranslations('pods'),
    getTranslations('common'),
  ])
  // Only members (and the creator) can see a class (0013); joining happens
  // only with the code, at /join/{code}.
  if (!cls || !membership) {
    redirect('/classes')
  }
  const unknown = tCommon('unknownPerson')
  const closed = closedClasses.closed.has(classId)

  const url = joinUrl(await appOrigin(), cls.join_code)
  const shortUrl = shortJoinUrl(url)
  const svg = await qrSvg(url)
  const inviteCard = (notice?: 'teacher' | 'student') => (
    <InviteCard
      url={url}
      shortUrl={shortUrl}
      code={cls.join_code}
      groupedCode={groupedCode(cls.join_code)}
      classTitle={cls.name}
      qrSvg={svg}
      renewClassId={membership.role === 'organizer' ? classId : undefined}
      notice={notice}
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
    const locale = (await getLocale()) as Locale
    return (
      <TeacherClassView
        classId={classId}
        details={{ name: cls.name, university: cls.university, term: cls.term }}
        studentCount={Number(byCode?.member_count ?? 0)}
        closed={closed}
        canSettle={closedClasses.stored}
        newClassHref={creator?.can_create_classes ? '/classes#create-class' : null}
        summary={<TeamSummary classId={classId} />}
        projects={((classProjects as ClassProjectRow[] | null) ?? []).map((p) => ({
          id: p.id,
          title: p.title,
          deadline: p.deadline ?? '',
          deadlineLabel: p.deadline ? formatDate(p.deadline, locale) : null,
          every: String(p.checkin_every_days),
          tasks: rowsFromTasks(p.tasks),
        }))}
        plan={plan}
        cardEnabled={cardPaymentsEnabled()}
        paidReturn={paidReturn}
        roster={!rosterError && rosterRows ? (rosterRows as RosterRow[]) : null}
        teamLimit={teamLimit}
        announcements={(announcementRows as Announcement[] | null) ?? []}
        milestones={milestoneError ? null : (milestoneRows as MilestoneStatus[] | null)}
        invite={inviteCard(plan && !planView(plan).covered ? 'teacher' : undefined)}
      />
    )
  }

  const [{ data: podRows }, { data: classmates }, { data: invitations }, { data: byCode }, announcements] = await Promise.all([
    // The teams with their people, and my own team's projects (the policies
    // hide every other team's).
    supabase
      .from('pairings')
      .select('id, pairing_members(user_id, profiles(display_name)), projects(id)')
      .eq('class_id', classId)
      .eq('status', 'active')
      .eq('projects.status', 'active')
      .order('created_at')
      .order('joined_at', { referencedTable: 'pairing_members' }),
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
    // 0074: whether the link I can share still lets anyone in.
    supabase.rpc('class_by_join_code', { code: cls.join_code }).maybeSingle<{ takes_students?: boolean }>(),
    loadAnnouncements(supabase, classId),
  ])

  const pods = (podRows ?? []) as unknown as Pod[]
  const podIds = pods.map((p) => p.id)
  const membersByPod = new Map(pods.map((p) => [p.id, p.pairing_members]))
  const myPodIds = new Set(pods.filter((p) => p.pairing_members.some((m) => m.user_id === user.id)).map((p) => p.id))

  const invitationList = (invitations as Invitation[] | null) ?? []
  const invitesToMe = invitationList.filter(
    (i) => i.kind === 'invite' && i.invitee_id === user.id
  )
  // My own requests, by the team I asked.
  const myRequests = new Map(
    invitationList.filter((i) => i.kind === 'request' && i.invitee_id === user.id).map((i) => [i.pod_id, i.id])
  )
  // Between a team and a person only one thing waits at a time, whoever in the
  // team invited them or whether they asked themselves.
  const waitingPairs = new Set(invitationList.map((i) => `${i.pod_id}:${i.invitee_id}`))

  const classmateNames = new Map<string, string>(
    (classmates ?? []).map((c) => [
      c.user_id,
      (c.profiles as unknown as { display_name: string } | null)?.display_name ?? unknown,
    ])
  )

  const myPods = podIds.filter((id) => myPodIds.has(id))
  const otherPods = podIds.filter((id) => !myPodIds.has(id))

  // One pod per class (0012): anyone already in a pod here can't be invited.
  const inAPod = new Set(pods.flatMap((p) => p.pairing_members.map((m) => m.user_id)))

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
  const hasProject = (pods.find((p) => p.id === myPodId)?.projects.length ?? 0) > 0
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
        project: hasProject ? 'started' : 'none',
      },
    ],
  })

  // Said once above the teams, not under each: a big class has many.
  const canAsk = otherPods.some((id) => !myRequests.has(id) && !isTeamFull((membersByPod.get(id) ?? []).length, teamLimit.limit))

  // 次にやること already has the button to my team's board: one is enough. A
  // closed class shows no such card.
  const stepOpensBoard = !closed && (step.kind === 'openProject' || step.kind === 'startProject')

  const sectionHead = (id: string, heading: string, why: string, action?: React.ReactNode) => (
    <div className="-mb-3.5 flex items-start justify-between gap-3 px-0.5">
      <div className="min-w-0">
        <h2 id={id} tabIndex={-1} className="font-heading text-[17px] leading-7 font-bold text-ink outline-none">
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
            {myPods.length > 0 && !stepOpensBoard && (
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
            <ClassAnnouncements rows={announcements} />
          </div>

          {invitesToMe.length > 0 && (
            <section
              id="invitations"
              aria-labelledby="invitations-heading"
              className="flex scroll-mt-4 flex-col gap-7 lg:col-span-2"
            >
              <h2 id="invitations-heading" className="-mb-3.5 px-0.5 font-heading text-[17px] leading-7 font-bold text-ink">
                {t('invitationsHeading')}
              </h2>
              <ul className="flex flex-col gap-7">
                {invitesToMe.map((inv) => (
                  <li key={inv.id} className="rule-card tint-hudson flex flex-wrap items-center justify-between gap-x-3 px-5 py-5">
                    <RuleSnap>
                      <span className="text-sm leading-7 text-ink [overflow-wrap:anywhere]">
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
                        !waitingPairs.has(`${podId}:${id}`)
                    )
                    .map(([id, displayName]) => ({ id, displayName }))
                  // Someone who has started or joined another team since can't be let in.
                  const incomingRequests = invitationList.filter((i) => i.kind === 'request' && i.pod_id === podId && !inAPod.has(i.invitee_id))
                  // Invited by any of us. In another team by now: nothing to wait for.
                  const invited = invitationList.filter((i) => i.kind === 'invite' && i.pod_id === podId && !inAPod.has(i.invitee_id))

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
                                  <span className="min-w-0 text-sm text-ink [overflow-wrap:anywhere]">{classmateNames.get(req.invitee_id) ?? unknown}</span>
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
                            {invited.length > 0 && (
                              <div className="flex flex-col gap-1">
                                <h3 className="text-[13px] leading-6 font-semibold text-ink">{t('sentHeading')}</h3>
                                <ul className="flex flex-col">
                                  {invited.map((i) => {
                                    const name = classmateNames.get(i.invitee_id) ?? unknown
                                    return (
                                      <li key={i.id} className="flex min-h-11 items-center justify-between gap-3">
                                        <span className="min-w-0 text-sm leading-6 text-ink [overflow-wrap:anywhere]">
                                          {i.inviter_id === user.id
                                            ? t('sentLine', { name })
                                            : t('sentBy', { name, by: classmateNames.get(i.inviter_id) ?? unknown })}
                                        </span>
                                        {i.inviter_id === user.id && (
                                          <TakeBackButton classId={classId} invitationId={i.id} spoken={t('takeBackInvite', { name })} focusAfter="pod-heading" />
                                        )}
                                      </li>
                                    )
                                  })}
                                </ul>
                              </div>
                            )}
                            <LeavePodButton classId={classId} podId={podId} alone={podMembers.length === 1} />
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
              <InviteDisclosure label={t('showLinkQr')}>{inviteCard(byCode?.takes_students === false ? 'student' : undefined)}</InviteDisclosure>
            </section>
            )}

            {/* Asking to join another pod only makes sense while you have none. */}
            {myPods.length === 0 && (
              <section id="other-pods" aria-labelledby="other-pods-heading" className="flex scroll-mt-4 flex-col gap-7">
                <h2 id="other-pods-heading" tabIndex={-1} className="-mb-3.5 px-0.5 font-heading text-[17px] leading-7 font-bold text-ink outline-none">
                  {t('otherPods')}
                </h2>
                {canAsk && <p className="-mb-3.5 px-0.5 text-[13px] leading-7 text-muted">{t('requestHint')}</p>}
                {otherPods.length === 0 ? (
                  <p className="px-0.5 text-sm leading-7 text-muted">{t('noOtherPods')}</p>
                ) : (
                  <ul className="flex flex-col gap-7">
                    {otherPods.map((podId) => {
                      const podMembers = membersByPod.get(podId) ?? []
                      const isFull = isTeamFull(podMembers.length, teamLimit.limit)
                      const myRequest = myRequests.get(podId)

                      return (
                        <li key={podId} className="rule-card flex flex-wrap items-center justify-between gap-x-3 px-5 py-5">
                          <div className="flex min-w-0 flex-col">
                            <span className="text-sm leading-7 text-ink [overflow-wrap:anywhere]">{memberNames(podId) || t('emptyPod')}</span>
                            <span className="font-meta text-xs leading-7 text-muted">{memberCount(podId)}</span>
                          </div>
                          {myRequest ? (
                            <div className="flex flex-wrap items-center gap-x-3">
                              <span className="text-[13px] leading-7 font-semibold text-ink">
                                {t(isFull ? 'full' : 'requested', { max: teamLimit.limit })}
                              </span>
                              <TakeBackButton classId={classId} invitationId={myRequest} spoken={t('takeBackRequest')} focusAfter="other-pods-heading" />
                            </div>
                          ) : isFull ? (
                            <span className="text-[13px] leading-7 font-semibold text-ink">{t('full', { max: teamLimit.limit })}</span>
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
