'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { secondaryButtonClass } from '@/components/buttons'
import { NudgeDialog, nudgeTarget, type NudgeTarget } from './nudge-dialog'

// 声をかける for one teammate, with the same pop-up as in チームのいま: a small link
// on their card on the board, or (`full`) a button that says who it is for,
// where several people can be meant (the check-in page).
export function NudgeButton({ podId, me, to, name, full = false }: { podId: string; me: string; to: string; name: string; full?: boolean }) {
  const t = useTranslations('nudges')
  const [target, setTarget] = useState<NudgeTarget | null>(null)

  return (
    <div className="max-w-full">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={t('openTo', { name })}
        className={
          full
            ? `${secondaryButtonClass} max-w-full`
            : 'min-h-11 text-xs font-medium text-accent-text underline underline-offset-2'
        }
        onClick={() => setTarget((before) => nudgeTarget(to, name, before))}
      >
        {full ? <span className="truncate">{t('openTo', { name })}</span> : t('open')}
      </button>
      <NudgeDialog podId={podId} me={me} target={target} />
    </div>
  )
}
