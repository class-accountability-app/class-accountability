'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { NudgeDialog, nudgeTarget, type NudgeTarget } from './nudge-dialog'

// 声をかける on a teammate's card on the board: the same pop-up as in チームのいま.
export function NudgeButton({ podId, me, to, name }: { podId: string; me: string; to: string; name: string }) {
  const t = useTranslations('nudges')
  const [target, setTarget] = useState<NudgeTarget | null>(null)

  return (
    <div>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={t('openTo', { name })}
        className="min-h-11 text-xs font-medium text-accent-text underline underline-offset-2"
        onClick={() => setTarget((before) => nudgeTarget(to, name, before))}
      >
        {t('open')}
      </button>
      <NudgeDialog podId={podId} me={me} target={target} />
    </div>
  )
}
