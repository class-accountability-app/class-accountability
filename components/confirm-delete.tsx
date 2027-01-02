'use client'

import { useEffect, useId, useRef, useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import type { ActionResult, ErrorKey } from '@/lib/errors'
import { trySend } from '@/lib/try-send'
import { FormError } from '@/components/form-errors'
import { primaryButtonClass, secondaryButtonClass, smallButtonClass } from '@/components/buttons'

// Deleting something for good: a text button first, on the students' pages a
// small one (`small`), then a step that says what goes, like
// 「プロジェクトを完了する」. Focus moves to that step and back. `keep` is the
// way out where キャンセル could be read as the thing itself (calling off a
// meeting).
export function ConfirmDelete({
  label,
  title,
  body,
  confirm,
  keep,
  onDelete,
  onDone,
  small = false,
}: {
  label: string
  title: string
  body: string
  confirm: string
  keep?: string
  onDelete: () => Promise<ActionResult>
  onDone: () => void
  small?: boolean
}) {
  const tCommon = useTranslations('common')
  const id = useId()
  const openRef = useRef<HTMLButtonElement>(null)
  const titleRef = useRef<HTMLParagraphElement>(null)
  const wasAsking = useRef(false)
  const [asking, setAsking] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)

  useEffect(() => {
    if (asking) {
      // The whole step, buttons included, clear of the phone's tab bar
      // (scroll-padding in globals.css).
      titleRef.current?.focus({ preventScroll: true })
      titleRef.current?.parentElement?.scrollIntoView({ block: 'nearest' })
    } else if (wasAsking.current) openRef.current?.focus()
    wasAsking.current = asking
  }, [asking])

  if (!asking) {
    return (
      <button
        ref={openRef}
        type="button"
        className={`self-start ${small ? smallButtonClass : 'inline-flex min-h-11 items-center text-sm font-semibold text-accent-text underline underline-offset-4'}`}
        onClick={() => {
          setError(null)
          setAsking(true)
        }}
      >
        {label}
      </button>
    )
  }

  return (
    <div role="group" aria-labelledby={`${id}-title`} aria-describedby={`${id}-body`} className="rule-card tint-hudson flex flex-col px-5 py-5">
      <p ref={titleRef} id={`${id}-title`} tabIndex={-1} className="font-heading text-[17px] leading-7 font-bold text-ink outline-none [overflow-wrap:anywhere]">
        {title}
      </p>
      <p id={`${id}-body`} className="text-sm leading-7 text-ink">
        {body}
      </p>
      <div className="flex flex-wrap gap-3 pt-3.5">
        <button
          type="button"
          disabled={isPending}
          className={primaryButtonClass}
          onClick={() =>
            startTransition(async () => {
              setError(null)
              const result = await trySend(onDelete())
              if (result.error) setError(result.error)
              else onDone()
            })
          }
        >
          {isPending ? tCommon('working') : confirm}
        </button>
        <button type="button" disabled={isPending} className={secondaryButtonClass} onClick={() => setAsking(false)}>
          {keep ?? tCommon('cancel')}
        </button>
      </div>
      <FormError error={error} />
    </div>
  )
}
