'use client'

import { useId, useRef, useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import type { ErrorKey } from '@/lib/errors'
import { trySend } from '@/lib/try-send'
import { FieldError, describedField, useFocusFirstInvalid } from '@/components/form-errors'
import { sendInvite } from './actions'
import { primaryButtonClass } from '@/components/buttons'

export function InviteForm({
  podId,
  eligibleClassmates,
}: {
  podId: string
  eligibleClassmates: { id: string; displayName: string }[]
}) {
  const t = useTranslations('pods')
  const id = useId()
  const containerRef = useRef<HTMLDivElement>(null)
  const [selectedId, setSelectedId] = useState('')
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)
  // Who was just invited: they leave the list, which is then nobody again.
  const [sentTo, setSentTo] = useState<string | null>(null)
  useFocusFirstInvalid(containerRef, error)

  const sent = (
    <p role="status" className="text-[13px] leading-6 font-semibold text-status-active [overflow-wrap:anywhere]">
      {sentTo ? t('inviteSent', { name: sentTo }) : ''}
    </p>
  )

  if (eligibleClassmates.length === 0) {
    return (
      <div className="flex flex-col">
        {sent}
        <p className="text-[13px] leading-6 text-muted">{t('noOneToInvite')}</p>
      </div>
    )
  }

  const selectId = `${id}-invitee`
  const errorId = `${selectId}-error`

  function handleInvite() {
    const person = eligibleClassmates.find((c) => c.id === selectedId)
    setSentTo(null)
    if (!person) {
      setError('inviteeRequired')
      return
    }
    setError(null)
    startTransition(async () => {
      const result = await trySend(sendInvite(podId, person.id))
      setError(result.error)
      if (!result.error) {
        setSentTo(person.displayName)
        setSelectedId('')
      }
    })
  }

  return (
    <div ref={containerRef} className="flex flex-col gap-1.5 border-t border-dashed border-border pt-3">
      <label htmlFor={selectId} className="text-[15px] font-semibold text-ink">
        {t('inviteLabel')}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <select
          id={selectId}
          value={selectedId}
          onChange={(e) => {
            setSelectedId(e.target.value)
            setError(null)
          }}
          className="h-11 min-w-0 flex-1 rounded-lg border border-outline bg-surface px-3 text-base text-ink"
          {...describedField(error, errorId, `${selectId}-hint`)}
        >
          {/* Nobody is chosen for you: one tap used to invite whoever came first. */}
          <option value="" disabled>
            {t('invitePick')}
          </option>
          {eligibleClassmates.map((c) => (
            <option key={c.id} value={c.id}>
              {c.displayName}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={handleInvite}
          disabled={isPending}
          className={`${primaryButtonClass} h-11 px-4 text-sm`}
        >
          {isPending ? t('inviting') : t('invite')}
        </button>
      </div>
      <p id={`${selectId}-hint`} className="text-[13px] leading-6 text-muted">
        {t('inviteHint')}
      </p>
      <FieldError id={errorId} error={error} />
      {sent}
    </div>
  )
}
