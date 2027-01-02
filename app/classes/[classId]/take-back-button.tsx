'use client'

import { useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import type { ErrorKey } from '@/lib/errors'
import { trySend } from '@/lib/try-send'
import { FormError } from '@/components/form-errors'
import { smallButtonClass } from '@/components/buttons'
import { focusHeading } from '@/components/use-step-focus'
import { takeBackInvitation } from './actions'

// 取り消す on an invitation or a request to join that waits for an answer
// (0077). It takes its own row off the page: `focusAfter` is the id of a
// heading that stays. `spoken` says which one, for a screen reader.
export function TakeBackButton({
  classId,
  invitationId,
  spoken,
  focusAfter,
}: {
  classId: string
  invitationId: string
  spoken: string
  focusAfter: string
}) {
  const t = useTranslations('pods')
  const tCommon = useTranslations('common')
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)

  return (
    <div className="flex flex-col items-end">
      <button
        type="button"
        aria-label={spoken}
        disabled={isPending}
        className={smallButtonClass}
        onClick={() =>
          startTransition(async () => {
            setError(null)
            const result = await trySend(takeBackInvitation(classId, invitationId))
            if (result.error) setError(result.error)
            else focusHeading(focusAfter)
          })
        }
      >
        {isPending ? tCommon('working') : t('takeBack')}
      </button>
      <FormError error={error} />
    </div>
  )
}
