'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useLocale, useTranslations } from 'next-intl'
import type { Locale } from '@/i18n/config'
import { formatDate, formatDayAgo } from '@/lib/date'
import { initialOf, tintOf, memberStatuses, onlineFirst, type AwayRow, type MemberStatus, type PresenceRow } from '@/lib/team-status'
import { NudgeDialog, nudgeTarget, type NudgeTarget } from '@/components/nudges/nudge-dialog'
import { NudgeIcon } from '@/components/nudges/nudge-icon'
import { smallButtonClass } from '@/components/buttons'
import { FoldChevron } from '@/components/fold-chevron'
import { StatusDot } from './status-dot'
import { useTeamPresence } from './use-team-presence'

// As many columns as fit; a card is never narrower than its words need.
const cardGrid = 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-2'

// チームのいま (2026-11-15): who is here right now, at the top of Home and the
// board. One card per teammate, online people first, each with a badge, a
// status shape and the status in words; an online teammate's card lights up
// in their own colour. It shows only what the team already
// sees (0035, 0049): open now, the last DAY opened (never the time), お休み.
// 「今日開きました」 is that same day, said as its own state. On phones the
// cards fold into one row of badges. Pressing a teammate's card opens 声をかける
// for them (2026-12-24), and the speech bubble on it says so; my own card is
// not a button.
export function TeamStatus({
  podId,
  me,
  members,
  initial,
  initialAway,
  sharing,
  slim = false,
}: {
  podId: string
  me: string
  members: { id: string; name: string }[]
  initial: PresenceRow[]
  initialAway: AwayRow[]
  // Whether my own green dot is shown to the team (設定 → オンライン表示).
  sharing: boolean
  // The board: only the row of badges until it is opened, on anything smaller
  // than a wide computer window, so my tasks below it start early.
  slim?: boolean
}) {
  const t = useTranslations('teamStatus')
  const tNudges = useTranslations('nudges')
  const locale = useLocale() as Locale
  const { presence, away } = useTeamPresence(podId, initial, initialAway)
  const [target, setTarget] = useState<NudgeTarget | null>(null)

  const nameOf = new Map(members.map((m) => [m.id, m.name]))
  const memberIds = members.map((m) => m.id)
  const statuses = onlineFirst(memberStatuses(memberIds, presence, away))
  const online = statuses.filter((s) => s.state === 'online').length

  const card = (s: MemberStatus) => {
    const name = nameOf.get(s.id) ?? ''
    const line =
      s.state === 'online'
        ? t('openNow')
        : s.state === 'away'
          ? t('awayUntil', { date: formatDate(s.awayUntil!, locale) })
          : s.state === 'today'
            ? t('today')
            : s.state === 'offline'
              ? t('lastDay', { when: formatDayAgo(s.lastSeenDay!, locale) })
              : t('never')
    // Online: the card lights up in this member's tint (globals.css
    // .member-card). The words and the dot still say it.
    const cardClass = `member-card light-${tintOf(memberIds, s.id, me)} flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left ${
      s.state === 'online' ? 'is-lit' : s.state === 'away' ? 'is-away' : s.state === 'today' ? 'is-today' : ''
    }`
    const content = (
      <>
        <span className="relative shrink-0">
          <span
            aria-hidden
            className="member-badge flex h-10 w-10 items-center justify-center rounded-full bg-surface text-base font-bold text-ink shadow-[inset_0_0_0_1.5px_var(--ink)]"
          >
            {initialOf(name)}
          </span>
          <StatusDot state={s.state} className="absolute -right-0.5 -bottom-0.5 ring-2 ring-surface" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-[15px] leading-6 font-semibold text-ink [overflow-wrap:anywhere]">
            {s.id === me ? t('you', { name }) : name}
          </span>
          <span className={`text-[13px] leading-5 ${s.state === 'online' ? 'font-bold text-ink' : 'text-ink'}`}>{line}</span>
          {s.state === 'online' && s.awayUntil && (
            <span className="text-xs leading-5 text-muted">{t('awayUntil', { date: formatDate(s.awayUntil, locale) })}</span>
          )}
        </span>
      </>
    )
    return (
      <li key={s.id} className="flex">
        {s.id === me ? (
          <div className={cardClass}>{content}</div>
        ) : (
          <button
            type="button"
            aria-haspopup="dialog"
            className={cardClass}
            onClick={() => setTarget((before) => nudgeTarget(s.id, name, before))}
          >
            {content}
            {/* Lights up under the cursor itself, not with the whole card. */}
            <span
              title={tNudges('open')}
              className="tap-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink hover:bg-surface"
            >
              <NudgeIcon />
              <span className="sr-only">{tNudges('open')}</span>
            </span>
          </button>
        )}
      </li>
    )
  }

  const sharingNote = (
    <p className="text-[13px] leading-6 text-muted">
      {sharing ? t('sharingOn') : t('sharingOff')}{' '}
      <Link href="/settings" className="font-semibold text-ink underline underline-offset-4">
        {t('settings')}
      </Link>
    </p>
  )

  return (
    <section
      aria-labelledby="team-status-heading"
      className={`rule-card flex flex-col px-5 ${slim ? 'gap-1 py-3 xl:gap-2.5 xl:py-5' : 'gap-2.5 py-5'}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id="team-status-heading" className="font-heading text-[17px] leading-7 font-bold text-ink">
          {t('heading')}
        </h2>
        <p className="inline-flex items-center gap-2 text-sm leading-7 font-semibold text-ink" aria-live="polite">
          {online > 0 && <StatusDot state="online" className="h-2.5 w-2.5" />}
          {online > 0 ? t('count', { online, total: members.length }) : t('none')}
        </p>
      </div>
      {/* Phones: one row of badges (a tap opens everyone's card), so the
          team's status doesn't fill the first screen. From 640px (slim: from
          1280px) the cards are always shown. */}
      <details className={`group ${slim ? 'xl:hidden' : 'sm:hidden'}`}>
        <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-2 [&::-webkit-details-marker]:hidden">
          {statuses.map((s) => (
            <span key={s.id} className="relative shrink-0">
              <span
                aria-hidden
                className={`member-badge-solo light-${tintOf(memberIds, s.id, me)} ${s.state === 'online' ? 'is-lit' : ''} flex h-10 w-10 items-center justify-center rounded-full bg-surface text-base font-bold text-ink shadow-[inset_0_0_0_1.5px_var(--ink)]`}
              >
                {initialOf(nameOf.get(s.id) ?? '')}
              </span>
              <StatusDot state={s.state} className="absolute -right-0.5 -bottom-0.5 ring-2 ring-surface" />
            </span>
          ))}
          {/* Slim: the arrow says it opens, so a team of five fits on one line. */}
          <span className={slim ? 'sr-only' : `${smallButtonClass} ml-auto`}>
            <span className="group-open:hidden">{t('showAll')}</span>
            <span className="hidden group-open:inline">{t('hideAll')}</span>
            {!slim && <FoldChevron small />}
          </span>
          {slim && (
            <span className="ml-auto">
              <FoldChevron />
            </span>
          )}
        </summary>
        <ul className={`${cardGrid} pt-2.5`}>{statuses.map(card)}</ul>
        {slim && <div className="pt-2">{sharingNote}</div>}
      </details>
      <ul className={`${cardGrid} ${slim ? 'max-xl:hidden' : 'max-sm:hidden'}`}>{statuses.map(card)}</ul>
      <div className={slim ? 'max-xl:hidden' : undefined}>{sharingNote}</div>
      <NudgeDialog podId={podId} me={me} target={target} />
    </section>
  )
}
