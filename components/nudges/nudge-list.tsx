'use client'

import { createContext, useContext, useOptimistic, type ReactNode } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { formatTimeAgo } from '@/lib/date'
import type { Locale } from '@/i18n/config'
import { Fold } from '@/components/fold'

// The newest ones on the board; the rest under one line.
const SHOWN = 3

export type NudgeItem = {
  id: string
  from_user_id: string
  to_user_id: string
  content: string | null
  created_at: string
}

// A sent nudge shows in the list at once instead of after the server round
// trip. useOptimistic keeps it only while the send is in flight: when the
// action finishes, the page's fresh server data (with the real row) takes
// over; if the send fails (e.g. the nudge limit), it disappears again.
const AddNudge = createContext<(nudge: NudgeItem) => void>(() => {})
const Nudges = createContext<NudgeItem[]>([])

export function NudgeListProvider({
  nudges,
  children,
}: {
  nudges: NudgeItem[]
  children: ReactNode
}) {
  const [optimistic, addOptimistic] = useOptimistic(nudges, (list, nudge: NudgeItem) => [
    nudge,
    ...list,
  ])
  return (
    <AddNudge.Provider value={addOptimistic}>
      <Nudges.Provider value={optimistic}>{children}</Nudges.Provider>
    </AddNudge.Provider>
  )
}

// Call inside the same transition as the server action.
export function useAddNudge() {
  return useContext(AddNudge)
}

export function NudgeList({ names, unknownName }: { names: Record<string, string>; unknownName: string }) {
  const t = useTranslations('nudges')
  const locale = useLocale() as Locale
  const nudges = useContext(Nudges)
  const now = new Date()
  const nameOf = (id: string) => names[id] ?? unknownName

  if (nudges.length === 0) {
    return <p className="text-sm text-muted">{t('empty')}</p>
  }

  const row = (n: NudgeItem) => (
    <li key={n.id} className="rule-card flex flex-col gap-1 px-5 py-4">
      <span className="text-sm leading-6 text-ink">
        {t.rich('line', {
          from: nameOf(n.from_user_id),
          to: nameOf(n.to_user_id),
          content: n.content ?? '',
          sender: (chunks) => <span className="font-medium text-accent-text">{chunks}</span>,
          recipient: (chunks) => <span className="font-medium">{chunks}</span>,
        })}
      </span>
      <span className="font-meta text-xs text-muted">{formatTimeAgo(n.created_at, locale, now)}</span>
    </li>
  )

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-3">{nudges.slice(0, SHOWN).map(row)}</ul>
      {nudges.length > SHOWN && (
        <Fold small label={t('older', { count: nudges.length - SHOWN })}>
          <ul className="flex flex-col gap-3 pt-1.5">{nudges.slice(SHOWN).map(row)}</ul>
        </Fold>
      )}
    </div>
  )
}
