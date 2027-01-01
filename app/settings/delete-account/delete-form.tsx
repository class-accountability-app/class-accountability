'use client'

import { useId, useRef, useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import type { ErrorKey } from '@/lib/errors'
import { isConfirmWord } from '@/lib/delete-account'
import { FieldError, describedField, useFocusFirstInvalid } from '@/components/form-errors'
import { releaseThisDevice } from '@/components/push'
import { clearAll } from '@/lib/local-draft'
import { clearQueue, isOffline } from '@/lib/offline-log'
import { trySend } from '@/lib/try-send'
import { deleteAccount } from './actions'

// Type 「削除」 / "delete" to enable the button. On success the action signs
// out and redirects to the landing page, so there's no success state here.
export function DeleteAccountForm() {
  const t = useTranslations('deleteAccount')
  const id = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const [word, setWord] = useState('')
  const [error, setError] = useState<ErrorKey | null>(null)
  const [isPending, startTransition] = useTransition()
  useFocusFirstInvalid(formRef, error)

  const fieldId = `${id}-confirm`
  const errorId = `${fieldId}-error`
  const ready = isConfirmWord(word)

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    if (!ready) {
      setError('confirmWordMismatch')
      return
    }
    // Before anything on this device goes: the account can't be reached now.
    if (isOffline(navigator)) {
      setError('sendFailed')
      return
    }
    const formData = new FormData(e.currentTarget)
    startTransition(async () => {
      // The push rows cascade with the account (0018); this drops the
      // browser's side too, so nothing is left subscribed on this device.
      await releaseThisDevice()
      // Unsaved writing in this browser (Prompt 12); the saved text goes
      // with the account (0019's cascades).
      await clearAll({ seal: true })
      await clearQueue({ seal: true })
      const result = await trySend(deleteAccount(formData))
      if (result?.error) setError(result.error)
    })
  }

  // The confirm word is the only field, so every error sits under it.
  return (
    <form ref={formRef} onSubmit={handleSubmit} noValidate className="flex flex-col gap-2.5">
      <label htmlFor={fieldId} className="text-sm font-semibold text-ink">
        {t('confirmLabel')}
      </label>
      <input
        id={fieldId}
        name="confirm"
        type="text"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        value={word}
        onChange={(e) => {
          setWord(e.target.value)
          setError(null)
        }}
        className="h-12 min-w-0 rounded-lg border border-outline bg-surface px-3.5 text-base text-ink"
        {...describedField(error, errorId)}
      />
      <FieldError id={errorId} error={error} />
      <button
        type="submit"
        disabled={!ready || isPending}
        className="btn inline-flex min-h-12 items-center justify-center rounded-full bg-accent px-4 text-[15px] font-semibold text-white disabled:opacity-50"
      >
        {isPending ? t('deleting') : t('submit')}
      </button>
    </form>
  )
}
