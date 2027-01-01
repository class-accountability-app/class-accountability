'use client'

import { useId, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { ErrorKey } from '@/lib/errors'
import { trySend } from '@/lib/try-send'
import { FormError } from '@/components/form-errors'
import { setOnlineSharing } from './actions'

// 設定's 「オンライン表示」 (0035): whether teammates see the live dot. The day
// of the last visit is shown either way (the privacy policy says so).
export function OnlineRow({ initialOn }: { initialOn: boolean }) {
  const t = useTranslations('settings.online')
  const id = useId()
  const router = useRouter()
  const [on, setOn] = useState(initialOn)
  const [error, setError] = useState<ErrorKey | null>(null)
  const [isPending, startTransition] = useTransition()
  const labelId = `${id}-label`
  const hintId = `${id}-hint`

  function toggle() {
    const next = !on
    setOn(next)
    setError(null)
    startTransition(async () => {
      const result = await trySend(setOnlineSharing(next))
      if (result.error) {
        setOn(!next)
        setError(result.error)
        return
      }
      // The layout passes the setting to the live channels (0051), which
      // rejoin with it: off stops announcing me at once.
      router.refresh()
    })
  }

  return (
    <div className="py-3">
      <div className="flex items-center justify-between gap-4">
        <div>
          <div id={labelId} className="text-[15px] font-semibold text-ink">
            {t('label')}
          </div>
          <div id={hintId} className="mt-0.5 text-[13px] leading-[1.6] text-muted">
            {t('hint')}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby={labelId}
          aria-describedby={hintId}
          aria-busy={isPending}
          disabled={isPending}
          onClick={toggle}
          className={`relative h-8 w-13 shrink-0 rounded-full border disabled:opacity-50 ${
            on ? 'border-accent bg-accent' : 'border-outline bg-surface-container-highest'
          }`}
        >
          <span
            aria-hidden
            className={`absolute top-[0.1875rem] h-6 w-6 rounded-full border border-outline bg-surface ${
              on ? 'left-[1.4375rem]' : 'left-[0.1875rem]'
            }`}
          />
        </button>
      </div>
      <FormError error={error} />
    </div>
  )
}
