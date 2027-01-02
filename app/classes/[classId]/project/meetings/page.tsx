import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getLocale, getTranslations } from 'next-intl/server'
import type { Locale } from '@/i18n/config'
import { createPageClient } from '@/lib/supabase/server'
import { primaryButtonClass } from '@/components/buttons'
import { PodProgressLink } from '@/components/pod-progress-link'
import { loadMyPodProject } from '../load'
import { Fold } from '@/components/fold'
import { chosenStart, formatMeeting, isUpcoming, loadMeetingNotes, loadPolls, pastMeetings, type Poll } from './load'
import { stillAhead } from '@/lib/meeting-poll'
import { ProjectLine } from '@/components/project/project-line'
import { pageTitle } from '@/lib/page-title'

export const generateMetadata = () => pageTitle('meetings')

// The past ones shown before the rest are folded.
const NEWEST_PAST = 5

// 打ち合わせ: upcoming meetings, polls still being answered, 日程をきめる, and the
// meetings that are over, whose notes the team comes back for.
export default async function MeetingsPage({ params }: { params: Promise<{ classId: string }> }) {
  const { classId } = await params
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

  const now = new Date()
  const polls = await loadPolls(supabase, pod.project.id)
  const upcoming = polls
    .filter((p) => isUpcoming(p, now))
    .sort((a, b) => (chosenStart(a) ?? '').localeCompare(chosenStart(b) ?? ''))
  const open = polls.filter((p) => p.status === 'open')
  const past = pastMeetings(polls, now)
  const notes = await loadMeetingNotes(supabase, past)
  const base = `/classes/${classId}/project/meetings`
  const pastRow = (p: Poll) => {
    const when = formatMeeting(chosenStart(p)!, p.durationMinutes, locale)
    return <PodProgressLink key={p.id} href={`${base}/${p.id}`} title={p.title} sub={notes.has(p.id) ? `${when} · ${t('meetings.hasNote')}` : when} />
  }

  return (
    // Soft pastel (2026-11-06): a light kicker over a bold title, the new
    // poll button beside it, and a poll still waiting on my answer on Hudson.
    <div className="flex flex-1 flex-col px-4 py-7 sm:px-6">
      <div className="mx-auto flex w-full max-w-md flex-col gap-7 md:max-w-xl">
        <div className="px-0.5">
          <Link href={`/classes/${classId}/project`} className="-ml-2 inline-flex min-h-11 items-center rounded-full px-2 text-sm font-semibold text-ink hover:bg-surface-container">
            {t('back')}
          </Link>
          <div className="flex flex-wrap items-end justify-between gap-x-5 gap-y-3">
            <h1 className="font-heading text-[28px] leading-tight font-light text-ink lg:text-[36px]">
              {t('meetings.titleKicker')}
              <br />
              <span className="font-bold">{t('meetings.title')}</span>
            </h1>
            <Link href={`${base}/new`} className={primaryButtonClass}>
              {t('meetings.new')}
            </Link>
          </div>
          <p className="pt-2 text-sm leading-7 text-muted">{t('meetings.why')}</p>
          <ProjectLine projects={pod.projects} project={pod.project} />
        </div>

        <section aria-labelledby="upcoming-heading" className="flex flex-col gap-7">
          <h2 id="upcoming-heading" className="-mb-3.5 px-0.5 font-heading text-[17px] leading-7 font-bold text-ink">
            {t('meetings.upcoming')}
          </h2>
          {upcoming.length === 0 ? (
            <p className="rule-card px-5 py-5 text-sm leading-7 text-muted">{t('meetings.noUpcoming')}</p>
          ) : (
            upcoming.map((p) => (
              <PodProgressLink
                key={p.id}
                href={`${base}/${p.id}`}
                title={p.title}
                sub={formatMeeting(chosenStart(p)!, p.durationMinutes, locale)}
              />
            ))
          )}
        </section>

        <section aria-labelledby="open-heading" className="flex flex-col gap-7">
          <h2 id="open-heading" className="-mb-3.5 px-0.5 font-heading text-[17px] leading-7 font-bold text-ink">
            {t('meetings.open')}
          </h2>
          {open.length === 0 ? (
            <p className="rule-card px-5 py-5 text-sm leading-7 text-muted">{t('meetings.noOpen')}</p>
          ) : (
            open.map((p) => {
              const answered = new Set(p.votes.map((v) => v.userId)).size
              const mine = p.votes.some((v) => v.userId === user.id)
              const over = stillAhead(p.options, now).length === 0
              return (
                <PodProgressLink
                  key={p.id}
                  href={`${base}/${p.id}`}
                  title={p.title}
                  sub={
                    over
                      ? t('vote.allPassed')
                      : mine
                        ? t('meetings.answered', { answered, total: pod.members.length })
                        : `${t('meetings.notAnswered')} · ${t('meetings.answered', { answered, total: pod.members.length })}`
                  }
                  tone={mine || over ? undefined : 'attention'}
                />
              )
            })
          )}
        </section>

        {past.length > 0 && (
          <section aria-labelledby="past-heading" className="flex flex-col gap-3.5">
            <h2 id="past-heading" className="px-0.5 font-heading text-[17px] leading-7 font-bold text-ink">
              {t('meetings.past')}
            </h2>
            {past.slice(0, NEWEST_PAST).map(pastRow)}
            {past.length > NEWEST_PAST && (
              <Fold small label={t('meetings.older', { count: past.length - NEWEST_PAST })}>
                <div className="flex flex-col gap-3.5 pt-1.5">{past.slice(NEWEST_PAST).map(pastRow)}</div>
              </Fold>
            )}
          </section>
        )}
      </div>
    </div>
  )
}
