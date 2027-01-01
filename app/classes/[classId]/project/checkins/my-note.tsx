'use client'

import { useEffect, useId, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { ErrorKey } from '@/lib/errors'
import { trySend } from '@/lib/try-send'
import { FieldError, FormError, describedField } from '@/components/form-errors'
import { primaryButtonClass, secondaryButtonClass } from '@/components/buttons'
import { updateCheckinNote } from '../edit-actions'
import { NOTE_CLASS } from './note-class'

// The note on my own check-in, with 直す (0066). Only the words change: the
// numbers stay what the database recorded when I shared.
export function MyNote({ classId, checkinId, note }: { classId: string; checkinId: string; note: string | null }) {
  const t = useTranslations('project.feed')
  const tCheckin = useTranslations('project.checkin')
  const tCommon = useTranslations('common')
  const router = useRouter()
  const id = useId()
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  const editRef = useRef<HTMLButtonElement>(null)
  const messageRef = useRef<HTMLParagraphElement>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)
  const noteError = error === 'tooLong' ? error : null
  const editing = draft !== null

  useEffect(() => {
    if (editing) fieldRef.current?.focus()
  }, [editing])
  // The form that had focus is gone: take focus to what happened.
  useEffect(() => {
    if (saved) messageRef.current?.focus()
  }, [saved])

  if (!editing) {
    return (
      <>
        {note && <p className={NOTE_CLASS}>{note}</p>}
        <p ref={messageRef} role="status" tabIndex={-1} className="text-sm leading-7 text-status-active outline-none empty:hidden">
          {saved && t('noteSaved')}
        </p>
        <button
          ref={editRef}
          type="button"
          className="inline-flex min-h-11 items-center self-start text-[13px] font-semibold text-accent-text underline underline-offset-4"
          onClick={() => {
            setSaved(false)
            setError(null)
            setDraft(note ?? '')
          }}
        >
          {note ? t('noteEdit') : t('noteAdd')}
        </button>
      </>
    )
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-3.5"
      onSubmit={(e) => {
        e.preventDefault()
        setError(null)
        startTransition(async () => {
          const result = await trySend(updateCheckinNote(classId, checkinId, draft))
          if (result.error) {
            setError(result.error)
            return
          }
          router.refresh()
          setDraft(null)
          setSaved(true)
        })
      }}
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-note`} className="text-sm font-semibold text-ink">
          {tCheckin('noteLabel')}
        </label>
        <textarea
          ref={fieldRef}
          id={`${id}-note`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={280}
          rows={4}
          className="w-full rounded-lg border border-outline bg-surface px-3.5 py-2.5 text-base leading-7 text-ink"
          {...describedField(noteError, `${id}-note-error`, `${id}-fine`)}
        />
        <FieldError id={`${id}-note-error`} error={noteError} />
        <p id={`${id}-fine`} className="text-[13px] leading-6 text-ink">
          {t('noteFine')}
        </p>
      </div>
      <div className="flex gap-2.5">
        <button type="submit" disabled={isPending} className={`${primaryButtonClass} flex-1`}>
          {isPending ? tCommon('working') : t('noteSave')}
        </button>
        <button
          type="button"
          disabled={isPending}
          className={secondaryButtonClass}
          onClick={() => {
            setDraft(null)
            // The button comes back with the next render.
            requestAnimationFrame(() => editRef.current?.focus())
          }}
        >
          {tCommon('cancel')}
        </button>
      </div>
      <FormError error={noteError ? null : error} />
    </form>
  )
}
