'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { secondaryButtonClass, smallButtonClass } from '@/components/buttons'
import { NudgeDialog, nudgeTarget, type NudgeTarget } from './nudge-dialog'

// 声をかける for one teammate, with the same pop-up as in チームのいま: a small button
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
        className={full ? `${secondaryButtonClass} max-w-full` : smallButtonClass}
        onClick={() => setTarget((before) => nudgeTarget(to, name, before))}
      >
        {full ? <span className="truncate">{t('openTo', { name })}</span> : t('open')}
      </button>
      <NudgeDialog podId={podId} me={me} target={target} />
    </div>
  )
}
