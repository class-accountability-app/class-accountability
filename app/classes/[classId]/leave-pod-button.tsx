'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import type { ErrorKey } from '@/lib/errors'
import { trySend } from '@/lib/try-send'
import { FormError } from '@/components/form-errors'
import { primaryButtonClass, secondaryButtonClass, smallButtonClass } from '@/components/buttons'
import { leavePod } from './actions'

// ポッドを抜ける, with the same in-place confirm as 削除 in あなたの最近の記録:
// focus goes to キャンセル (the safe choice), Escape backs out, and backing out
// returns focus to ポッドを抜ける.
//
// `alone`: I am the last one in the team, so it goes with its project and
// everything in it. Said before the button is pressed, and in the question.
export function LeavePodButton({ classId, podId, alone }: { classId: string; podId: string; alone: boolean }) {
  const t = useTranslations('pods')
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<ErrorKey | null>(null)
  const [isPending, startTransition] = useTransition()
  const leaveRef = useRef<HTMLButtonElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const wasConfirming = useRef(false)

  useEffect(() => {
    if (confirming) cancelRef.current?.focus()
    else if (wasConfirming.current) leaveRef.current?.focus()
    wasConfirming.current = confirming
  }, [confirming])

  function handleLeave() {
    setError(null)
    startTransition(async () => {
      const result = await trySend(leavePod(classId, podId, alone))
      if (result.error) setError(result.error)
      // On success the page re-renders without this pod, and this unmounts.
    })
  }

  if (!confirming) {
    return (
      <div className="border-t border-dashed border-border pt-3">
        <button
          ref={leaveRef}
          type="button"
          onClick={() => setConfirming(true)}
          className={smallButtonClass}
        >
          {t('leavePod')}
        </button>
        <p className="pt-1 text-[13px] leading-6 text-muted">{t(alone ? 'leaveHintAlone' : 'leaveHint')}</p>
      </div>
    )
  }

  return (
    <div
      role="group"
      aria-labelledby={`leave-confirm-${podId}`}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !isPending) setConfirming(false)
      }}
      className="flex flex-col gap-2 rounded-lg border border-accent-text bg-page-bg p-3"
    >
      <p id={`leave-confirm-${podId}`} className="text-sm leading-7 text-ink">
        {t(alone ? 'leaveConfirmAlone' : 'leaveConfirm')}
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleLeave}
          disabled={isPending}
          className={primaryButtonClass}
        >
          {isPending ? t('leaving') : t(alone ? 'leaveYesAlone' : 'leaveYes')}
        </button>
        <button
          ref={cancelRef}
          type="button"
          onClick={() => setConfirming(false)}
          disabled={isPending}
          className={secondaryButtonClass}
        >
          {t('leaveNo')}
        </button>
      </div>
      <FormError error={error} />
    </div>
  )
}
