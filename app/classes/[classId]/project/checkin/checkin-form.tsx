'use client'

import { useId, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { ErrorKey } from '@/lib/errors'
import { trySend } from '@/lib/try-send'
import { FieldError, FormError, describedField } from '@/components/form-errors'
import { primaryButtonClass } from '@/components/buttons'
import { submitCheckin } from '../actions'

// The note and 仲間に共有する. Once shared, it goes to the check-in feed.
export function CheckinForm({ classId, projectId }: { classId: string; projectId: string }) {
  const t = useTranslations('project')
  const tCommon = useTranslations('common')
  const router = useRouter()
  const id = useId()
  const [note, setNote] = useState('')
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)
  const noteError = error === 'tooLong' ? error : null

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    startTransition(async () => {
      const result = await trySend(submitCheckin(classId, projectId, note))
      if (result.error) {
        setError(result.error)
        return
      }
      router.push(`/classes/${classId}/project/checkins`)
    })
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-note`} className="flex items-center gap-2.5 font-heading text-[17px] leading-7 font-bold text-ink">
          <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink font-meta text-[13px] text-page-bg">
            2
          </span>
          {t('checkin.noteLabel')}
        </label>
        <textarea
          id={`${id}-note`}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={280}
          rows={4}
          placeholder={t('checkin.notePlaceholder')}
          className="w-full rounded-lg border border-outline bg-surface px-3.5 py-2.5 text-base leading-7 text-ink placeholder:text-muted"
          {...describedField(noteError, `${id}-note-error`, `${id}-fine`)}
        />
        <FieldError id={`${id}-note-error`} error={noteError} />
        {/* Feature batch 1: tap a prompt to start a line with it. */}
        <div className="flex flex-wrap gap-2 pt-1" role="group" aria-label={t('checkin.promptsLabel')}>
          {(['promptDone', 'promptStuck', 'promptNext'] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() =>
                setNote((current) => {
                  const line = `${t(`checkin.${key}`)}`
                  const next = current.trim() === '' ? line : `${current.replace(/\s+$/, '')}\n${line}`
                  return next.slice(0, 280)
                })
              }
              className="inline-flex min-h-11 items-center rounded-full bg-surface px-4 text-sm font-semibold text-ink shadow-[inset_0_0_0_1.5px_var(--ink)] hover:bg-surface-container"
            >
              ＋ {t(`checkin.${key}`)}
            </button>
          ))}
        </div>
      </div>
      <button type="submit" disabled={isPending} className={`${primaryButtonClass} w-full`}>
        {isPending ? tCommon('sending') : t('checkin.send')}
      </button>
      <p id={`${id}-fine`} className="text-[13px] leading-7 text-muted">
        {t('checkin.fine')}
      </p>
      <FormError error={noteError ? null : error} />
    </form>
  )
}
