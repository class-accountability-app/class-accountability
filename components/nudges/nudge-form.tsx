'use client'

import { useId, useState, useTransition, type RefObject } from 'react'
import { useTranslations } from 'next-intl'
import type { ErrorKey } from '@/lib/errors'
import { FieldError, describedField, useFocusFirstInvalid } from '@/components/form-errors'
import { useStepFocus } from '@/components/use-step-focus'
import { emptyActionClass } from '@/components/empty-state'
import { sendNudge } from '@/app/classes/[classId]/project/nudge-actions'
import { useAddNudge } from './nudge-list'

// Sending a nudge, shared by the board's inline form (below) and the popup a
// teammate's name opens (nudge-dialog.tsx).
export function useSendNudge({
  podId,
  fromUserId,
  toUserId,
  onSent,
}: {
  podId: string
  fromUserId: string
  toUserId: string
  onSent: () => void
}) {
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)
  const addNudge = useAddNudge()

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    const formData = new FormData(e.currentTarget)
    const content = formData.get('content')?.toString().trim() ?? ''

    if (!content) {
      setError('nudgeEmpty')
      return
    }
    if (content.length > 280) {
      setError('tooLong')
      return
    }

    startTransition(async () => {
      // Shown in the list right away; replaced by the saved row when the
      // page's data refreshes, or removed again if sending fails.
      addNudge({
        id: `pending-${Date.now()}`,
        from_user_id: fromUserId,
        to_user_id: toUserId,
        content,
        created_at: new Date().toISOString(),
      })
      const result = await sendNudge(podId, toUserId, formData)
      if (result.error) {
        setError(result.error)
        return
      }
      onSent()
    })
  }

  return { isPending, error, handleSubmit }
}

function NudgeFields({
  podId,
  fromUserId,
  toUserId,
  formRef,
  onSent,
  onCancel,
}: {
  podId: string
  fromUserId: string
  toUserId: string
  formRef: RefObject<HTMLFormElement | null>
  onSent: () => void
  onCancel: () => void
}) {
  const t = useTranslations('nudges')
  const tCommon = useTranslations('common')
  const id = useId()
  const { isPending, error, handleSubmit } = useSendNudge({ podId, fromUserId, toUserId, onSent })
  useFocusFirstInvalid(formRef, error)

  const fieldId = `${id}-message`
  const errorId = `${fieldId}-error`

  return (
    // w-full makes the open form wrap onto its own line under the name
    // (the card's header row is flex-wrap), instead of widening the row.
    <form
      ref={formRef}
      tabIndex={-1}
      aria-label={t('open')}
      onSubmit={handleSubmit}
      noValidate
      className="flex w-full flex-col gap-2 text-left outline-none"
    >
      <label htmlFor={fieldId} className="text-sm font-medium text-ink">
        {t('messageLabel')}
      </label>
      <textarea
        id={fieldId}
        name="content"
        maxLength={280}
        rows={2}
        placeholder={t('messagePlaceholder')}
        className="w-full rounded-lg border border-outline bg-surface px-2 py-1.5 text-ink placeholder:text-muted"
        {...describedField(error, errorId)}
      />
      <FieldError id={errorId} error={error} />
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={isPending}
          className="btn rounded-full bg-accent px-3 py-2 text-xs font-medium text-white disabled:opacity-50"
        >
          {isPending ? tCommon('sending') : t('submit')}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="text-xs text-muted underline underline-offset-2"
        >
          {tCommon('cancel')}
        </button>
      </div>
    </form>
  )
}

// `block` shows the closed state as a full-width button (an empty state's action).
export function NudgeForm({
  podId,
  fromUserId,
  toUserId,
  block = false,
}: {
  podId: string
  fromUserId: string
  toUserId: string
  block?: boolean
}) {
  const t = useTranslations('nudges')
  const [isOpen, setIsOpen] = useState(false)
  const [sent, setSent] = useState(false)
  const { openerRef, stepRef } = useStepFocus<HTMLFormElement>(isOpen, { field: true })

  if (!isOpen) {
    return (
      <div className={`flex flex-col gap-1 ${block ? 'items-stretch' : 'items-start'}`}>
        <button
          ref={openerRef}
          type="button"
          onClick={() => {
            setSent(false)
            setIsOpen(true)
          }}
          className={
            block
              ? emptyActionClass
              : 'min-h-11 text-xs font-medium text-accent-text underline underline-offset-2'
          }
        >
          {t('open')}
        </button>
        <p role="status" className="text-xs text-muted">
          {sent ? t('sent') : ''}
        </p>
      </div>
    )
  }

  return (
    <NudgeFields
      podId={podId}
      fromUserId={fromUserId}
      toUserId={toUserId}
      formRef={stepRef}
      onCancel={() => setIsOpen(false)}
      onSent={() => {
        setIsOpen(false)
        setSent(true)
        setTimeout(() => setSent(false), 3000)
      }}
    />
  )
}
