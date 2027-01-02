import type { Metadata } from 'next'
import Link from 'next/link'
import { getLocale, getTranslations } from 'next-intl/server'
import type { Locale } from '@/i18n/config'
import { createPageClient } from '@/lib/supabase/server'
import { cookies } from 'next/headers'
import { CURRENT_PROJECT_COOKIE, parseCurrentProjects } from '@/lib/current-project'
import { homeProjects } from '@/lib/home-project'
import { ProjectFinishedNotice } from '@/components/home/project-finished-notice'
import { ProjectHome } from '@/components/home/project-home'
import { TeamChangeNotice } from '@/components/home/team-change-notice'
import { TeacherViewNotice } from '@/components/home/teacher-view-notice'
import { TermsNotice } from '@/components/home/terms-notice'
import { WaitingCard } from '@/components/home/waiting-card'
import { TERMS_EFFECTIVE, showTeacherViewNotice, showTermsNotice } from '@/lib/terms-notice'
import { finishedSince } from '@/lib/finished-notice'
import { loadTeamChanges } from '@/lib/team-change'
import { nextStep } from '@/lib/next-step'
import { classHref } from '@/lib/nav'
import { formatDateWithWeekday, formatFullDate, formatPastDate, tokyoToday } from '@/lib/date'
import { NextStepCard } from '@/components/next-step-card'
import { JoinClassButton } from '@/components/join-class-button'
import { Landing } from '@/components/landing/landing'
import { loadClosedClasses } from './classes/closed'
import { loadAsks } from './classes/[classId]/asks'
import { loadPollAsks } from './classes/[classId]/project/meetings/load'

// / is the page crawlers and link previews see (always logged out), so it is
// indexed and carries the landing title and description.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('metadata')
  return {
    title: t('landingTitle'),
    description: t('landingDescription'),
    robots: { index: true, follow: true },
    alternates: { canonical: '/' },
    openGraph: {
      title: t('landingTitle'),
      description: t('landingDescription'),
      url: '/',
    },
  }
}

type MembershipRow = {
  class_id: string
  joined_at: string
  role: 'student' | 'organizer'
  classes: { id: string; name: string; term: string } | null
}

// Home (project first, 2026-10-30; a real Home again since 2026-11-06). A
// student whose team has a project sees what is theirs to do in it (tasks,
// check-in, meeting, 声かけ, announcements) with the board one tap away. What
// others wait for me to answer comes first, from all my classes (2027-01-01).
// Everyone else gets the greeting,
// the one next step (lib/next-step.ts: join a class, answer an invitation,
// start or join a team, start the project) and their classes. On the notebook
// rule (--rule, 28px): text in 28px lines, cards whole lines tall, gaps of one
// line. No email here (it lives only in 設定), and no ログアウト.
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ deleted?: string }>
}) {
  const supabase = await createPageClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Logged out: the public landing page (after deleting an account, with
  // 「アカウントを削除しました」 on top). Logged in: Home.
  if (!user) {
    const { deleted } = await searchParams
    return <Landing accountDeleted={deleted === '1'} />
  }

  // Project first: a student whose team has a project sees its summary here
  // (components/home/project-home.tsx), the one due soonest, with a link to
  // the others. RLS returns only the projects of pods I am in.
  const now = new Date()
  const [{ data: projectRows }, { data: finishedRows }, { closed }, { data: profile }, { data: memberships }, { data: pods }, asks, pollAsks, teamChanges, jar, t, locale] = await Promise.all([
    supabase
      .from('projects')
      .select('id, title, deadline, created_at, pairings!inner(class_id, status)')
      .eq('pairings.status', 'active')
      .eq('status', 'active'),
    supabase
      .from('projects')
      .select('id, title, finished_at, pairings!inner(class_id, status)')
      .eq('pairings.status', 'active')
      .eq('status', 'done')
      .gte('finished_at', finishedSince(now))
      .order('finished_at', { ascending: false }),
    // 0064: a closed class is left out of Home; クラス still lists it.
    loadClosedClasses(supabase),
    supabase.from('profiles').select('display_name, can_create_classes').eq('id', user.id).single(),
    supabase
      .from('class_memberships')
      .select('class_id, joined_at, role, classes(id, name, term)')
      .eq('user_id', user.id)
      .order('joined_at'),
    // My teams and how many are in each (RLS: pods in my classes).
    supabase
      .from('pairing_members')
      .select('pairing_id, pairings!inner(class_id, status, pairing_members(user_id))')
      .eq('user_id', user.id)
      .eq('pairings.status', 'active'),
    loadAsks(supabase, user.id),
    loadPollAsks(supabase, user.id, now),
    getTranslations('common').then((tCommon) => loadTeamChanges(supabase, user.id, tCommon('unknownPerson'))),
    cookies(),
    getTranslations('home'),
    getLocale() as Promise<Locale>,
  ])
  const { classId: homeClassId, others } = homeProjects(
    ((projectRows ?? []) as unknown as { id: string; title: string; deadline: string | null; created_at: string; pairings: { class_id: string } }[])
      .filter((r) => !closed.has(r.pairings.class_id))
      .map((r) => ({ classId: r.pairings.class_id, id: r.id, title: r.title, deadline: r.deadline, created_at: r.created_at })),
    parseCurrentProjects(jar.get(CURRENT_PROJECT_COOKIE)?.value),
    tokyoToday(now)
  )

  const teamSize = new Map(
    ((pods ?? []) as unknown as { pairings: { class_id: string; pairing_members: unknown[] } }[]).map((p) => [
      p.pairings.class_id,
      p.pairings.pairing_members.length,
    ])
  )
  const mine = ((memberships as MembershipRow[] | null) ?? [])
    .filter((m) => m.classes && !closed.has(m.class_id))
    .map((m) => ({
      id: m.class_id,
      name: m.classes!.name,
      term: m.classes!.term,
      organizer: m.role === 'organizer',
      podSize: teamSize.get(m.class_id) ?? null,
      invited: asks.invitedTo.has(m.class_id),
      project: (homeClassId === m.class_id || others.some((p) => p.classId === m.class_id) ? 'started' : 'none') as 'started' | 'none',
    }))
  // For a teacher's next step: which of my open classes have a team already.
  const teachesOnly = mine.every((c) => c.organizer)
  const classes = teachesOnly
    ? await Promise.all(
        mine.map(async (c) => {
          const { data } = await supabase.rpc('class_team_summary', { p_class: c.id })
          return { ...c, hasTeams: ((data as unknown[] | null) ?? []).length > 0 }
        })
      )
    : mine
  const signedUp = tokyoToday(new Date(user.created_at))
  const step = nextStep({ classes, canCreate: profile?.can_create_classes === true })
  // No class yet: the card below already is 「クラスに参加」 or 「クラスを作る」.
  const cardAddsClass = !homeClassId && (step.kind === 'join' || step.kind === 'createClass')
  const tClasses = await getTranslations('classes')
  const className = new Map(classes.filter((c) => !c.organizer).map((c) => [c.id, c.name]))
  const finished = ((finishedRows ?? []) as unknown as { id: string; title: string; finished_at: string; pairings: { class_id: string } }[]).filter((p) =>
    className.has(p.pairings.class_id)
  )
  // 次にやること already has the first invitation, when it is on the page.
  const stepInvites = !homeClassId && step.kind === 'invitation' ? step.classId : null

  // Soft pastel (2026-11-06): the date as a small line above a big
  // greeting, the next step on Penna, then my classes as cards.
  return (
    <div className="flex flex-1 flex-col px-4 py-7 sm:px-6 lg:pb-14">
      <div className="mx-auto flex w-full max-w-md flex-col gap-7 md:max-w-xl lg:max-w-4xl">
        <div className="flex flex-wrap items-end justify-between gap-x-5 gap-y-3 px-0.5">
          <div className="min-w-0">
            <time dateTime={now.toISOString()} className="font-meta text-[13px] leading-7 text-muted">
              {formatDateWithWeekday(now, locale)}
            </time>
            <h1 id="home-title" tabIndex={-1} className="font-heading text-[28px] leading-tight font-bold text-ink outline-none [overflow-wrap:anywhere] lg:text-[36px]">
              {profile?.display_name ? t('greeting', { name: profile.display_name }) : t('greetingNoName')}
            </h1>
          </div>
          {!cardAddsClass && <JoinClassButton canCreate={profile?.can_create_classes === true} />}
        </div>

        <WaitingCard
          requests={asks.requests.filter((r) => className.has(r.classId))}
          invitedTo={classes.filter((c) => c.invited && c.podSize === null && c.id !== stepInvites).map((c) => c.id)}
          polls={pollAsks.filter((p) => className.has(p.classId))}
          classNames={className}
          locale={locale}
          focusAfter="home-title"
        />

        {/* What changed without me: the teacher moved me, or a teammate finished the project. */}
        {teamChanges
          .filter((c) => className.has(c.classId))
          .map((c) => (
            <TeamChangeNotice key={c.classId} {...c} className={className.get(c.classId)!} focusAfter="home-title" />
          ))}
        {finished.map((p) => (
          <ProjectFinishedNotice
            key={p.id}
            classId={p.pairings.class_id}
            projectId={p.id}
            title={p.title}
            finishedAt={p.finished_at}
            date={formatPastDate(p.finished_at, locale, now)}
            focusAfter="home-title"
          />
        ))}

        {/* 2026-12-19: people from before the login page's consent line are told once that the 利用規約 apply from 1 January 2027. */}
        {showTermsNotice(tokyoToday(now), signedUp) && <TermsNotice effectiveLabel={formatFullDate(TERMS_EFFECTIVE, locale)} />}

        {/* 0046: students from before that are told once that the teacher can now see team boards. */}
        {showTeacherViewNotice(signedUp) && classes.some((c) => !c.organizer) && <TeacherViewNotice />}

        {homeClassId ? (
          <ProjectHome
            classId={homeClassId}
            className={className.get(homeClassId) ?? ''}
            userId={user.id}
            others={others.map((p) => ({ classId: p.classId, className: className.get(p.classId) ?? '', title: p.title, deadline: p.deadline }))}
            locale={locale}
          />
        ) : (
          <NextStepCard step={step} />
        )}

        {classes.length > 0 && (
          <section aria-labelledby="classes-heading" className="flex flex-col gap-3.5">
            <h2 id="classes-heading" className="px-0.5 font-heading text-[17px] leading-7 font-bold text-ink">
              {t(teachesOnly ? 'teachingHeading' : 'classesHeading')}
            </h2>
            <ul className="grid gap-4 md:grid-cols-2">
              {classes.map((c) => (
                <li key={c.id}>
                  {/* The same destination and worded action as the cards on
                      クラス: the team's board once I'm in a team there. */}
                  <Link
                    href={classHref({ id: c.id, inTeam: c.podSize !== null })}
                    className="rule-card flex min-h-[88px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-4 hover:bg-surface-container"
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="text-base leading-7 font-semibold text-ink [overflow-wrap:anywhere]">{c.name}</span>
                      <span className="font-meta text-[13px] leading-6 text-muted">
                        {c.term}
                        {c.organizer && !teachesOnly && ` · ${t('organizerMark')}`}
                      </span>
                    </span>
                    <span className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-surface px-3.5 text-[13px] font-semibold text-ink shadow-[inset_0_0_0_1.5px_var(--ink)]">
                      {c.organizer ? tClasses('actionManage') : c.podSize !== null ? tClasses('actionOpen') : tClasses('actionFindTeam')}
                      <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M9 6l6 6-6 6" />
                      </svg>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  )
}
