import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getLocale, getTranslations } from 'next-intl/server'
import type { Locale } from '@/i18n/config'
import { createPageClient } from '@/lib/supabase/server'
import { sortProjects } from '@/lib/current-project'
import { formatDate, formatPastDate, tokyoToday } from '@/lib/date'
import { CreateClassForm } from './create-class-form'
import { CodeJoinForm } from '@/components/code-join-form'
import { JoinClassButton } from '@/components/join-class-button'
import { classHref } from '@/lib/nav'
import { loadClosedClasses } from './closed'
import { pageTitle } from '@/lib/page-title'

export const generateMetadata = () => pageTitle('classes')

type MembershipRow = {
  class_id: string
  role: 'student' | 'organizer'
  classes: { id: string; name: string; term: string; join_code: string } | null
}
type PodRow = { pairings: { class_id: string; name: string | null; pairing_members: unknown[] } }
type ProjectRow = { id: string; title: string; deadline: string | null; created_at: string; pairings: { class_id: string } }

// クラス (2026-11-06: easier to organize several classes). The classes I teach
// and the classes I'm in, as two groups of cards; each card says in words
// where I stand (my team and project, or students and teams for a class I
// run). The ＋ at the top joins a class (students) or creates one (teachers,
// 0072); the code form shows inline only while a student has no class. Other
// classes aren't listed: since 0013 a class is visible only to its members,
// and the code is the only way in.
export default async function ClassesPage() {
  const supabase = await createPageClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  const [{ data: memberships }, { data: profile }, { data: podRows }, { data: projectRows }, { closed }, t, locale] = await Promise.all([
    supabase
      .from('class_memberships')
      .select('class_id, role, classes(id, name, term, join_code)')
      .eq('user_id', user.id)
      .order('joined_at'),
    supabase.from('profiles').select('can_create_classes').eq('id', user.id).maybeSingle(),
    // My teams and their sizes (RLS: pods in my classes).
    supabase
      .from('pairing_members')
      .select('pairings!inner(class_id, name, status, pairing_members(user_id))')
      .eq('user_id', user.id)
      .eq('pairings.status', 'active'),
    // My teams' active projects (RLS: only pods I am in).
    supabase
      .from('projects')
      .select('id, title, deadline, created_at, pairings!inner(class_id, status)')
      .eq('status', 'active')
      .eq('pairings.status', 'active'),
    loadClosedClasses(supabase),
    getTranslations('classes'),
    getLocale() as Promise<Locale>,
  ])

  const canCreate = profile?.can_create_classes === true
  const rows = ((memberships as MembershipRow[] | null) ?? []).filter((m) => m.classes !== null)
  const podOf = new Map(((podRows as unknown as PodRow[] | null) ?? []).map((p) => [p.pairings.class_id, p.pairings]))
  // A team with several: the one that comes first, as on its board.
  const projectOf = new Map(
    sortProjects((projectRows as unknown as ProjectRow[] | null) ?? [], tokyoToday())
      .reverse()
      .map((p) => [p.pairings.class_id, p])
  )

  // Classes I run: students (the join page's count) and teams (the summary has a row per team and active project, 0045).
  const teaching = await Promise.all(
    rows
      .filter((m) => m.role === 'organizer')
      .map(async (m) => {
        const [{ data: byCode }, { data: summary }] = await Promise.all([
          supabase.rpc('class_by_join_code', { code: m.classes!.join_code }).maybeSingle<{ member_count: number }>(),
          supabase.rpc('class_team_summary', { p_class: m.class_id }),
        ])
        return {
          ...m.classes!,
          action: t('actionManage'),
          lines: [t('metaStudents', { students: Number(byCode?.member_count ?? 0), teams: new Set(((summary as { team_no: number }[] | null) ?? []).map((r) => r.team_no)).size })],
        }
      })
  )
  const studying = rows
    .filter((m) => m.role === 'student')
    .map((m) => {
      const pod = podOf.get(m.class_id)
      const project = projectOf.get(m.class_id)
      const teamLine = pod
        ? pod.name
          ? t('metaTeamNamed', { team: pod.name, count: pod.pairing_members.length })
          : t('metaTeam', { count: pod.pairing_members.length })
        : t('metaNoTeam')
      const projectLine = project
        ? project.deadline
          ? t('metaProject', { title: project.title, date: formatDate(project.deadline, locale) })
          : project.title
        : pod
          ? t('metaNoProject')
          : null
      return {
        ...m.classes!,
        lines: [teamLine, projectLine].filter((l): l is string => !!l),
        needsTeam: !pod,
        inTeam: !!pod,
        action: pod ? t('actionOpen') : t('actionFindTeam'),
      }
    })

  // 0064: closed classes go to a list of their own at the end, still one tap
  // away; a class without a team there is nothing to act on any more.
  const open = <T extends { id: string }>(list: T[]) => list.filter((c) => !closed.has(c.id))
  const teachingOpen = open(teaching)
  const studyingOpen = open(studying)
  const ended = [...teaching, ...studying]
    .filter((c) => closed.has(c.id))
    .map((c) => ({ ...c, needsTeam: false, lines: [t('closedOn', { date: formatPastDate(closed.get(c.id)!, locale) })] }))

  // Each card says what tapping it does (2026-11-15), instead of a bare arrow,
  // and goes there: the team's board once I'm in a team, else the class page.
  const card = (c: { id: string; name: string; term: string; lines: string[]; needsTeam?: boolean; inTeam?: boolean; action: string }) => (
    <li key={c.id}>
      <Link
        href={classHref({ id: c.id, inTeam: c.inTeam === true })}
        className={`rule-card flex min-h-[96px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-4 hover:bg-surface-container ${c.needsTeam ? 'tint-hudson' : ''}`}
      >
        <span className="flex min-w-0 flex-col">
          <span className="font-meta text-xs leading-6 text-muted">{c.term}</span>
          <span className="text-[17px] leading-7 font-bold text-ink [overflow-wrap:anywhere]">{c.name}</span>
          {c.lines.map((line) => (
            <span key={line} className="text-[13px] leading-6 text-ink [overflow-wrap:anywhere]">
              {line}
            </span>
          ))}
        </span>
        <span className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-surface px-3.5 text-[13px] font-semibold text-ink shadow-[inset_0_0_0_1.5px_var(--ink)]">
          {c.action}
          <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 6l6 6-6 6" />
          </svg>
        </span>
      </Link>
    </li>
  )

  return (
    <div className="flex flex-1 flex-col px-4 pt-7 pb-8 sm:px-6">
      <div className="mx-auto flex w-full max-w-md flex-col gap-7 md:max-w-xl lg:max-w-4xl">
        <header className="flex flex-wrap items-end justify-between gap-x-5 gap-y-3 px-0.5">
          <div className="min-w-0">
            <h1 className="font-heading text-[28px] leading-tight font-bold text-ink lg:text-[36px]">{t('title')}</h1>
            {!canCreate && <p className="pt-1 text-sm leading-7 text-muted">{t('studentsJoin')}</p>}
          </div>
          {/* Without a class, the form below is the whole page. */}
          {rows.length > 0 && <JoinClassButton canCreate={canCreate} />}
        </header>

        {/* A teacher creates classes and never joins one (0072): their first
            thing here is the create form. */}
        {rows.length === 0 && !canCreate && (
          <section aria-labelledby="join-by-code" className="rule-card flex flex-col gap-3 px-5 py-5">
            <h2 id="join-by-code" className="font-heading text-[17px] leading-7 font-bold text-ink">
              {t('joinByCodeHeading')}
            </h2>
            <p className="text-sm leading-7 text-muted">{t('noClasses')}</p>
            <CodeJoinForm />
          </section>
        )}

        {teachingOpen.length > 0 && (
          <section aria-labelledby="teaching-heading" className="flex flex-col gap-3.5">
            <h2 id="teaching-heading" className="px-0.5 font-heading text-[17px] leading-7 font-bold text-ink">
              {t('teachingHeading', { count: teachingOpen.length })}
            </h2>
            <ul className="grid gap-4 md:grid-cols-2">{teachingOpen.map(card)}</ul>
          </section>
        )}

        {studyingOpen.length > 0 && (
          <section aria-labelledby="studying-heading" className="flex flex-col gap-3.5">
            <h2 id="studying-heading" className="px-0.5 font-heading text-[17px] leading-7 font-bold text-ink">
              {t('studyingHeading', { count: studyingOpen.length })}
            </h2>
            <ul className="grid gap-4 md:grid-cols-2">{studyingOpen.map(card)}</ul>
          </section>
        )}

        {ended.length > 0 && (
          <section aria-labelledby="ended-heading" className="flex flex-col gap-3.5">
            <h2 id="ended-heading" className="px-0.5 font-heading text-[17px] leading-7 font-bold text-ink">
              {t('endedHeading', { count: ended.length })}
            </h2>
            <ul className="grid gap-4 md:grid-cols-2">{ended.map(card)}</ul>
          </section>
        )}

        {canCreate && (
          <section id="create-class" aria-labelledby="create-class-heading" className="rule-card flex scroll-mt-4 flex-col gap-3 px-5 py-5">
            <h2 id="create-class-heading" className="font-heading text-[17px] leading-7 font-bold text-ink">
              {t('createHeading')}
            </h2>
            <CreateClassForm />
          </section>
        )}
      </div>
    </div>
  )
}
