'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { secondaryButtonClass } from '@/components/buttons'
import { NudgeDialog, nudgeTarget, type NudgeTarget } from './nudge-dialog'
import { NudgeIcon } from './nudge-icon'

// 声をかける for one teammate, with the same pop-up as in チームのいま: a small
// speech bubble beside their name on the board, or (`full`) a button that says
// who it is for, where several people can be meant (the check-in page).
export function NudgeButton({ podId, me, to, name, full = false }: { podId: string; me: string; to: string; name: string; full?: boolean }) {
  const t = useTranslations('nudges')
  const [target, setTarget] = useState<NudgeTarget | null>(null)

  return (
    <div className={full ? 'max-w-full' : 'shrink-0'}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={t('openTo', { name })}
        title={full ? undefined : t('openTo', { name })}
        className={
          full
            ? `${secondaryButtonClass} max-w-full`
            : // 44px to tap, without making the line with the name taller.
              '-my-2 -mr-2.5 flex h-11 w-11 items-center justify-center rounded-full text-ink hover:bg-surface-container'
        }
        onClick={() => setTarget((before) => nudgeTarget(to, name, before))}
      >
        {full ? (
          <span className="truncate">{t('openTo', { name })}</span>
        ) : (
          <span className="tap-icon">
            <NudgeIcon />
          </span>
        )}
      </button>
      <NudgeDialog podId={podId} me={me} target={target} />
    </div>
  )
}
