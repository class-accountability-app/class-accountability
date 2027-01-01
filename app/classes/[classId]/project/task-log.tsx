'use client'

import { useId, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { ErrorKey } from '@/lib/errors'
import { TASK_CHIPS, parseWholeAmount, type TaskMetric } from '@/lib/tasks'
import { FieldError, FormError, describedField } from '@/components/form-errors'
import { primaryButtonClass, secondaryButtonClass } from '@/components/buttons'
import { focusHeading, useStepFocus } from '@/components/use-step-focus'
import { isSignedOut } from '@/lib/login-ended'
import { isOffline, queueLog } from '@/lib/offline-log'
import { celebrateTaskDone } from '@/lib/celebrate'
import { isOldPage } from '@/lib/try-send'
import { ReloadButton } from '@/components/error-text'
import { logTaskProgress } from './actions'
import { controlClass } from './create-project-form'

// ＋記録 on one of my counted tasks (mockup view "log", inline instead of a
// sheet for now). Chips add to the field; the client id is made once per
// open form, so a double tap or a retry saves one entry.
export function TaskLog({
  classId,
  taskId,
  userId,
  title,
  metric,
  unit,
}: {
  classId: string
  taskId: string
  userId: string
  title: string
  metric: Exclude<TaskMetric, 'status'>
  unit: string | null
}) {
  const t = useTranslations('project')
  const tCommon = useTranslations('common')
  const router = useRouter()
  const id = useId()
  const amountRef = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const { openerRef, stepRef } = useStepFocus<HTMLFormElement>(open, { field: true })
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [clientId, setClientId] = useState(() => crypto.randomUUID())
  const [saved, setSaved] = useState<'saved' | 'queued' | 'queuedNewVersion' | null>(null)
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)

  const amountError = error === 'logAmountInvalid' ? error : null
  const noteError = error === 'tooLong' ? error : null

  function add(chip: number) {
    setAmount(String((parseWholeAmount(amount) ?? 0) + chip))
    setError(null)
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    if (parseWholeAmount(amount) === null) {
      setError('logAmountInvalid')
      amountRef.current?.focus()
      return
    }
    const done = (how: NonNullable<typeof saved>) => {
      setAmount('')
      setNote('')
      setClientId(crypto.randomUUID())
      setOpen(false)
      setSaved(how)
    }
    // No connection (feature batch 3), or a page from before the last release:
    // keep it on this phone and send later.
    const queue = async (how: 'queued' | 'queuedNewVersion' = 'queued') => {
      const ok = await queueLog({ clientId, userId, classId, taskId, title, amount, note, queuedAt: Date.now() })
      if (ok) done(how)
      else setError('offlineNotSaved')
    }
    startTransition(async () => {
      if (isOffline(navigator)) {
        await queue()
        return
      }
      let result
      try {
        result = await logTaskProgress(classId, taskId, { amount, note, clientId })
      } catch (error) {
        // Not kept for later: logging in on /login would throw it away. The form
        // stays as it is, and the login opens on top of it.
        if (isSignedOut(error)) {
          setError('signedOut')
          return
        }
        await queue(isOldPage(error) ? 'queuedNewVersion' : 'queued')
        return
      }
      if (result.error) {
        setError(result.error)
        return
      }
      // The row moves to the finished tasks and this form goes with it.
      const reached = 'reached' in result && result.reached
      if (reached) focusHeading('my-tasks-heading')
      done('saved')
      // 0054: this entry took the task to its target, so it is done now. The
      // celebration lives in the layout: this form disappears on refresh.
      if (reached) celebrateTaskDone(title, { taskId, userId, team: result.team })
      router.refresh()
    })
  }

  if (!open) {
    return (
      <div className="flex items-center gap-3 pb-3.5 lg:pb-1">
        <button
          ref={openerRef}
          type="button"
          className={secondaryButtonClass}
          onClick={() => {
            setOpen(true)
            setSaved(null)
          }}
        >
          {t('log.open')}
        </button>
        {saved && (
          <span role="status" className={`text-[13px] leading-7 ${saved === 'saved' ? 'text-status-active' : 'text-muted'}`}>
            {t(`log.${saved}`)}
            {saved === 'queuedNewVersion' && (
              <>
                {' '}
                <ReloadButton />
              </>
            )}
          </span>
        )}
      </div>
    )
  }

  return (
    <form ref={stepRef} tabIndex={-1} onSubmit={submit} noValidate className="flex flex-col gap-3.5 pb-3.5 outline-none lg:basis-full" aria-label={t('log.heading', { title })}>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-amount`} className="text-sm font-semibold text-ink">
          {metric === 'characters' ? t('log.amountCharacters') : t('log.amountCount', { unit: unit ?? '' })}
        </label>
        <div className="flex flex-wrap gap-2">
          {TASK_CHIPS[metric].map((chip) => (
            <button key={chip} type="button" onClick={() => add(chip)} className={`${secondaryButtonClass} min-w-14`}>
              +{chip}
            </button>
          ))}
        </div>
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
          {t('log.noteLabel')}
        </label>
        <input
          id={`${id}-note`}
          type="text"
          maxLength={280}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t('log.notePlaceholder')}
          className={controlClass}
          {...describedField(noteError, `${id}-note-error`)}
        />
        <FieldError id={`${id}-note-error`} error={noteError} />
      </div>
      <div className="flex gap-2.5">
        <button type="submit" disabled={isPending} className={`${primaryButtonClass} flex-1`}>
          {isPending ? tCommon('sending') : t('log.submit')}
        </button>
        <button type="button" onClick={() => setOpen(false)} className={secondaryButtonClass}>
          {tCommon('cancel')}
        </button>
      </div>
      <FormError error={amountError || noteError ? null : error} />
    </form>
  )
}
