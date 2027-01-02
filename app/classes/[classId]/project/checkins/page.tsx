import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getLocale, getTranslations } from 'next-intl/server'
import type { Locale } from '@/i18n/config'
import { createPageClient } from '@/lib/supabase/server'
import { addDaysYmd, formatDate } from '@/lib/date'
import { askedBy, feedRounds, missingCheckins, roundLastDay } from '@/lib/checkin'
import { snapshotItems } from '@/lib/project-board'
import { NudgeButton } from '@/components/nudges/nudge-button'
import { StatusStamp } from '@/components/status-stamp'
import { STATUS_PILL_CLASS, loadMyPodProject, taskValueText } from '../load'
import { MyNote } from './my-note'
import { NOTE_CLASS } from './note-class'
import { ProjectLine } from '@/components/project/project-line'
import { primaryButtonClass, secondaryButtonClass, smallButtonClass } from '@/components/buttons'
import { pageTitle } from '@/lib/page-title'

export const generateMetadata = () => pageTitle('checkins')

// The check-in feed (mockup view "feed"): one round's shares, who hasn't
// shared yet, and links to the rounds before and after (?round= its first
// day), back to the project's first. Check-ins are the pod's to read (0022);
// each card shows only what its member shared. I can fix the note on my own in
// this round and the one before (0066).
export default async function CheckinFeedPage({
  params,
  searchParams,
}: {
  params: Promise<{ classId: string }>
  searchParams: Promise<{ round?: string }>
}) {
  const [{ classId }, { round: which }] = await Promise.all([params, searchParams])
  const supabase = await createPageClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const [t, tCommon, locale] = await Promise.all([
    getTranslations('project'),
    getTranslations('common'),
    getLocale() as Promise<Locale>,
  ])
  const pod = await loadMyPodProject(supabase, classId, user.id, tCommon('unknownPerson'))
  if (!pod?.project) redirect(`/classes/${classId}/project`)
  const { project, members } = pod

  const now = new Date()
  const every = project.checkin_every_days
  const { data: stored } = await supabase
    .from('project_checkins')
    .select('round_start')
    .eq('project_id', project.id)
    .order('round_start', { ascending: false })
  const rounds = feedRounds(project.checkin_from, every, (stored ?? []).map((r) => r.round_start), now)
  const at = Math.max(which ? rounds.indexOf(which) : 0, 0)
  const roundStart = rounds[at]
  const older = rounds[at + 1]
  const newer = rounds[at - 1]
  // Nobody is asked any more for a round before the last one, and its notes
  // stay as the team read them (0066).
  // The database has the same rule (update_checkin_note).
  const recent = roundStart >= addDaysYmd(rounds[0], -every)

  const { data: rows } = await supabase
    .from('project_checkins')
    .select('id, user_id, round_start, note, snapshot, created_at')
    .eq('project_id', project.id)
    .eq('round_start', roundStart)
  const checkins = rows ?? []

  const nameOf = new Map(members.map((m) => [m.id, m.name]))
  const memberIds = members.map((m) => m.id)
  // Members in pod order; someone who left still shows if they shared.
  const shared = [...checkins].sort(
    (a, b) => (memberIds.indexOf(a.user_id) + 1 || 99) - (memberIds.indexOf(b.user_id) + 1 || 99)
  )
  const waiting = missingCheckins(
    askedBy(members, roundLastDay(rounds, roundStart, every)),
    checkins.map((c) => ({ userId: c.user_id, roundStart: c.round_start })),
    roundStart
  )
  const number = new Intl.NumberFormat(locale)
  const base = `/classes/${classId}/project/checkins`
  const dayOf = (round: string) => formatDate(roundLastDay(rounds, round, every), locale)
  const hrefOf = (round: string) => (round === rounds[0] ? base : `${base}?round=${round}`)

  return (
    // Soft pastel (2026-11-08): one card per share (mine on Penna, my own
    // work), each task as a line with its status pill, and who hasn't shared
    // yet on Hudson (needs attention).
    <div className="flex flex-1 flex-col px-4 py-7 sm:px-6">
      <div className="mx-auto flex w-full max-w-md flex-col gap-5 md:max-w-xl">
        <Link
          href={`/classes/${classId}/project`}
          className="-ml-2 inline-flex min-h-11 items-center self-start rounded-full px-2 text-sm font-semibold text-ink hover:bg-surface-container"
        >
          {t('back')}
        </Link>
        <div className="px-0.5">
          <h1 className="font-heading text-[28px] leading-tight font-bold text-ink [overflow-wrap:anywhere] lg:text-[36px]">
            {t('feed.title', { date: dayOf(roundStart) })}
          </h1>
          <p className="font-meta text-[13px] leading-7 text-muted">
            {shared.length + waiting.length === 0
              ? t('feed.nobody')
              : t('feed.sub', { shared: shared.length, total: shared.length + waiting.length })}
          </p>
          <ProjectLine projects={pod.projects} project={project} />
        </div>

        {shared.map((c) => {
          const items = snapshotItems(c.snapshot)
          const name = c.user_id === user.id ? t('you', { name: nameOf.get(user.id) ?? '' }) : (nameOf.get(c.user_id) ?? tCommon('unknownPerson'))
          return (
            <article key={c.user_id} className={`rule-card flex flex-col gap-2 px-5 py-5 ${c.user_id === user.id ? 'tint-penna' : ''}`}>
              <div className="flex min-h-7 items-center gap-2.5">
                <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink font-heading text-sm font-bold text-page-bg">
                  {[...name][0] ?? '?'}
                </span>
                <h2 className="flex-1 text-[15px] leading-7 font-semibold text-ink [overflow-wrap:anywhere]">{name}</h2>
                <StatusStamp status="active" />
              </div>
              {c.user_id === user.id && recent ? (
                <MyNote classId={classId} checkinId={c.id} note={c.note} />
              ) : (
                c.note && <p className={NOTE_CLASS}>{c.note}</p>
              )}
              {items.length === 0 ? (
                <p className="text-[13px] leading-7 text-muted">{t('feed.noItems')}</p>
              ) : (
                <ul className="flex flex-col">
                  {items.map((item) => (
                    <li key={item.taskId} className="flex min-h-9 items-center justify-between gap-2.5 border-b border-dashed border-ink/15 py-1 last:border-b-0">
                      <span className="min-w-0 text-[13px] leading-6 text-ink [overflow-wrap:anywhere]">
                        <span className="font-semibold">{item.title}</span>
                        {taskValueText(t, number, item, item.total) && (
                          <span className="font-meta text-muted"> · {taskValueText(t, number, item, item.total)}</span>
                        )}
                      </span>
                      <span className={`shrink-0 rounded-lg px-2 font-meta text-xs leading-5 font-bold ${STATUS_PILL_CLASS[item.status]}`}>
                        {t(`status.${item.status}`)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          )
        })}

        {recent && waiting.length > 0 && (
          <div className="rule-card tint-hudson flex flex-col gap-3.5 px-5 py-5">
            <p className="text-sm leading-7 text-ink">
              {t('feed.waiting', {
                names: waiting.map((id) => (id === user.id ? t('you', { name: nameOf.get(id) ?? '' }) : nameOf.get(id))).join(tCommon('listSeparator')),
              })}
            </p>
            {at === 0 && waiting.includes(user.id) && (
              <Link href={`/classes/${classId}/project/checkin`} className={`${primaryButtonClass} self-start`}>
                {t('checkin.submit')}
              </Link>
            )}
            {waiting.some((id) => id !== user.id) && (
              <div className="flex flex-wrap gap-2.5">
                {waiting
                  .filter((id) => id !== user.id)
                  .map((id) => (
                    <NudgeButton key={id} podId={pod.podId} me={user.id} to={id} name={nameOf.get(id) ?? tCommon('unknownPerson')} full />
                  ))}
              </div>
            )}
          </div>
        )}

        {(older || newer) && (
          <nav aria-label={t('feed.rounds')} className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-2.5">
              {older && (
                <Link href={hrefOf(older)} className={`${secondaryButtonClass} flex-1`}>
                  {at === 0 ? t('feed.previous') : t('feed.older', { date: dayOf(older) })}
                </Link>
              )}
              {newer && (
                <Link href={hrefOf(newer)} className={`${secondaryButtonClass} flex-1`}>
                  {at === 1 ? t('feed.current') : t('feed.newer', { date: dayOf(newer) })}
                </Link>
              )}
            </div>
            {at > 1 && (
              <Link href={base} className={`${smallButtonClass} self-center`}>
                {t('feed.current')}
              </Link>
            )}
          </nav>
        )}
      </div>
    </div>
  )
}
