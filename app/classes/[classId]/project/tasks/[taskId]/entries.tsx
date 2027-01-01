'use client'

import { useEffect, useId, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { ErrorKey } from '@/lib/errors'
import type { TaskMetric } from '@/lib/tasks'
import { trySend } from '@/lib/try-send'
import { Fold } from '@/components/fold'
import { FieldError, FormError, describedField } from '@/components/form-errors'
import { primaryButtonClass, secondaryButtonClass } from '@/components/buttons'
import { controlClass } from '../../create-project-form'
import { deleteProgress, updateProgress, type CorrectionResult } from '../../edit-actions'

// `value` is the plain number for the field, `amount` and `when` are ready to
// read ("+10枚", "今日 21:40").
export type Entry = { id: string; value: string; amount: string; when: string; note: string | null }

// A mistake is mostly noticed right away, so the newest few; the rest are folded.
const NEWEST = 5

// My own ＋記録 entries on one task, newest first, each with 直す and 削除 (0063).
export function Entries({
  classId,
  entries,
  metric,
  unit,
}: {
  classId: string
  entries: Entry[]
  metric: Exclude<TaskMetric, 'status'>
  unit: string | null
}) {
  const t = useTranslations('taskEdit.entries')
  const router = useRouter()
  const messageRef = useRef<HTMLParagraphElement>(null)
  const [open, setOpen] = useState<{ id: string; what: 'edit' | 'delete' } | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  // The row (or its form) that had focus is gone: take focus to what happened.
  useEffect(() => {
    if (message) messageRef.current?.focus()
  }, [message])

  function finished(result: CorrectionResult, text: string) {
    setOpen(null)
    setMessage([text, result.status === 'doing' && t('reopened'), result.status === 'done' && t('finished')].filter(Boolean).join(' '))
    router.refresh()
  }

  const row = (entry: Entry) => (
    <li key={entry.id} className="flex flex-col border-b border-dashed border-border py-2 last:border-b-0">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <p className="min-w-0 text-[15px] leading-7 text-ink [overflow-wrap:anywhere]">
          <span className="font-semibold">{entry.amount}</span>{' '}
          <span className="font-meta text-xs text-muted">{entry.when}</span>
        </p>
        {open?.id !== entry.id && (
          <div className="-mr-2 flex">
            {(['edit', 'delete'] as const).map((what) => (
              <button
                key={what}
                type="button"
                className="inline-flex min-h-11 min-w-11 items-center justify-center px-2 text-[13px] font-semibold text-accent-text underline underline-offset-4"
                onClick={() => {
                  setMessage(null)
                  setOpen({ id: entry.id, what })
                }}
              >
                {t(what)}
                <span className="sr-only">
                  {' '}
                  {entry.amount} {entry.when}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
      {entry.note && open?.id !== entry.id && (
        <p className="text-[13px] leading-6 text-muted [overflow-wrap:anywhere]">{entry.note}</p>
      )}
      {open?.id === entry.id && open.what === 'edit' && (
        <EditEntry
          classId={classId}
          entry={entry}
          label={metric === 'characters' ? t('amountCharacters') : t('amountCount', { unit: unit ?? '' })}
          onCancel={() => setOpen(null)}
          onSaved={(result) => finished(result, t('saved'))}
        />
      )}
      {open?.id === entry.id && open.what === 'delete' && (
        <DeleteEntry
          classId={classId}
          entry={entry}
          onCancel={() => setOpen(null)}
          onDeleted={(result) => finished(result, t('deleted'))}
        />
      )}
    </li>
  )

  return (
    <>
      <p ref={messageRef} role="status" tabIndex={-1} className="text-sm leading-7 text-status-active outline-none empty:hidden">
        {message}
      </p>
      {entries.length === 0 ? (
        <p className="text-sm leading-7 text-muted">{t('none')}</p>
      ) : (
        <>
          <ul className="flex flex-col">{entries.slice(0, NEWEST).map(row)}</ul>
          {entries.length > NEWEST && (
            <Fold label={t('older', { count: entries.length - NEWEST })}>
              <ul className="flex flex-col">{entries.slice(NEWEST).map(row)}</ul>
            </Fold>
          )}
        </>
      )}
    </>
  )
}

function EditEntry({
  classId,
  entry,
  label,
  onCancel,
  onSaved,
}: {
  classId: string
  entry: Entry
  label: string
  onCancel: () => void
  onSaved: (result: CorrectionResult) => void
}) {
  const t = useTranslations('taskEdit.entries')
  const tLog = useTranslations('project.log')
  const tCommon = useTranslations('common')
  const id = useId()
  const amountRef = useRef<HTMLInputElement>(null)
  const [amount, setAmount] = useState(entry.value)
  const [note, setNote] = useState(entry.note ?? '')
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)
  const amountError = error === 'logAmountInvalid' ? error : null
  const noteError = error === 'tooLong' ? error : null

  useEffect(() => {
    amountRef.current?.focus()
  }, [])

  return (
    <form
      noValidate
      className="flex flex-col gap-3.5 pt-1 pb-2"
      onSubmit={(e) => {
        e.preventDefault()
        setError(null)
        startTransition(async () => {
          const result = await trySend(updateProgress(classId, entry.id, { amount, note }))
          if (!result.error) {
            onSaved(result)
            return
          }
          setError(result.error)
          if (result.error === 'logAmountInvalid') amountRef.current?.focus()
        })
      }}
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-amount`} className="text-sm font-semibold text-ink">
          {label}
        </label>
        <input
          ref={amountRef}
          id={`${id}-amount`}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className={controlClass}
          {...describedField(amountError, `${id}-amount-error`)}
        />
        <FieldError id={`${id}-amount-error`} error={amountError} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-note`} className="text-sm font-semibold text-ink">
          {tLog('noteLabel')}
        </label>
        <input
          id={`${id}-note`}
          type="text"
          maxLength={280}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className={controlClass}
          {...describedField(noteError, `${id}-note-error`)}
        />
        <FieldError id={`${id}-note-error`} error={noteError} />
      </div>
      <div className="flex gap-2.5">
        <button type="submit" disabled={isPending} className={`${primaryButtonClass} flex-1`}>
          {isPending ? tCommon('working') : t('save')}
        </button>
        <button type="button" disabled={isPending} onClick={onCancel} className={secondaryButtonClass}>
          {tCommon('cancel')}
        </button>
      </div>
      <FormError error={amountError || noteError ? null : error} />
    </form>
  )
}

function DeleteEntry({
  classId,
  entry,
  onCancel,
  onDeleted,
}: {
  classId: string
  entry: Entry
  onCancel: () => void
  onDeleted: (result: CorrectionResult) => void
}) {
  const t = useTranslations('taskEdit.entries')
  const tCommon = useTranslations('common')
  const id = useId()
  const questionRef = useRef<HTMLParagraphElement>(null)
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)

  useEffect(() => {
    questionRef.current?.focus({ preventScroll: true })
    questionRef.current?.parentElement?.scrollIntoView({ block: 'nearest' })
  }, [])

  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-2 pt-1 pb-2">
      <p ref={questionRef} id={id} tabIndex={-1} className="text-sm leading-7 text-ink outline-none">
        {t('deleteQuestion', { amount: entry.amount })}
      </p>
      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          disabled={isPending}
          className={primaryButtonClass}
          onClick={() =>
            startTransition(async () => {
              setError(null)
              const result = await trySend(deleteProgress(classId, entry.id))
              if (result.error) setError(result.error)
              else onDeleted(result)
            })
          }
        >
          {isPending ? tCommon('working') : t('deleteConfirm')}
        </button>
        <button type="button" disabled={isPending} onClick={onCancel} className={secondaryButtonClass}>
          {tCommon('cancel')}
        </button>
      </div>
      <FormError error={error} />
    </div>
  )
}
