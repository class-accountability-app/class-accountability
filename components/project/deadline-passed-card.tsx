'use client'

import { useEffect, useId, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { ErrorKey } from '@/lib/errors'
import { DAY_RANGE } from '@/lib/date'
import { markFinishSeen } from '@/lib/finished-notice'
import { trySend } from '@/lib/try-send'
import { FieldError, FormError, describedField } from '@/components/form-errors'
import { primaryButtonClass, secondaryButtonClass } from '@/components/buttons'
import { finishProject } from '@/app/classes/[classId]/project/actions'
import { moveDeadline } from '@/app/classes/[classId]/project/edit-actions'

type Step = 'ask' | 'finish' | 'more'

// The project's deadline has passed and it is still open: is it finished, or
// does the team need more time? On the board and Home, for anyone in the team
// (both answers are already theirs to give: 0033, 0063). Hudson, because it
// needs attention. While it shows, neither page asks for a check-in.
export function DeadlinePassedCard({
  classId,
  projectId,
  deadline,
  today,
  openTasks,
  fromTeacher,
}: {
  classId: string
  projectId: string
  /** The passed deadline, already as text. */
  deadline: string
  /** The Tokyo day, 'YYYY-MM-DD': the earliest day the picker offers. */
  today: string
  openTasks: number
  fromTeacher: boolean
}) {
  const t = useTranslations('project.deadlinePassed')
  const tFinish = useTranslations('project.finish')
  const tCommon = useTranslations('common')
  const router = useRouter()
  const id = useId()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const dateRef = useRef<HTMLInputElement>(null)
  const [step, setStep] = useState<Step>('ask')
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)

  // The button that was pressed is gone in the next step, so the focus goes to
  // the new question. Not on the first render: the card must not take it.
  const lastStep = useRef<Step>('ask')
  useEffect(() => {
    if (lastStep.current === step) return
    lastStep.current = step
    headingRef.current?.focus()
  }, [step])

  function go(next: Step) {
    setError(null)
    setStep(next)
  }

  function finish() {
    setError(null)
    startTransition(async () => {
      const result = await trySend(finishProject(classId, projectId))
      if (result.error) return setError(result.error)
      markFinishSeen(projectId)
      // The board says what comes next, also when this was pressed on Home.
      router.push(`/classes/${classId}/project`)
      router.refresh()
    })
  }

  function extend(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    const day = new FormData(e.currentTarget).get('deadline')?.toString() ?? ''
    startTransition(async () => {
      const result = await trySend(moveDeadline(classId, projectId, day))
      if (result.error) {
        setError(result.error)
        dateRef.current?.focus()
        return
      }
      router.refresh()
    })
  }

  const dateError = error === 'deadlineInPast' || error === 'deadlineInvalid' ? error : null

  return (
    <section aria-labelledby={`${id}-heading`} className="rule-card tint-hudson flex flex-col px-5 py-5">
      <h2 id={`${id}-heading`} ref={headingRef} tabIndex={-1} className="font-heading text-[17px] leading-7 font-bold text-ink outline-none">
        {step === 'ask' ? t('title') : step === 'finish' ? tFinish('confirmTitle') : t('moreTitle')}
      </h2>

      {step === 'ask' && (
        <>
          <p className="text-sm leading-7 text-ink">{t('body', { date: deadline })}</p>
          <div className="flex flex-wrap gap-2.5 pt-3.5">
            <button type="button" className={primaryButtonClass} onClick={() => go('finish')}>
              {t('finished')}
            </button>
            <button type="button" className={secondaryButtonClass} onClick={() => go('more')}>
              {t('more')}
            </button>
          </div>
        </>
      )}

      {step === 'finish' && (
        <>
          {openTasks > 0 && <p className="text-sm leading-7 font-semibold text-ink">{t('openTasks', { count: openTasks })}</p>}
          <p className="text-sm leading-7 text-ink">{tFinish('confirmBody')}</p>
          <div className="flex flex-wrap gap-2.5 pt-3.5">
            <button type="button" disabled={isPending} className={primaryButtonClass} onClick={finish}>
              {isPending ? tCommon('working') : tFinish('confirm')}
            </button>
            <button type="button" disabled={isPending} className={secondaryButtonClass} onClick={() => go('ask')}>
              {tFinish('cancel')}
            </button>
          </div>
          <FormError error={error} />
        </>
      )}

      {step === 'more' && (
        <form onSubmit={extend} noValidate className="flex flex-col gap-1.5">
          {fromTeacher && <p className="text-sm leading-7 text-ink">{t('askTeacher')}</p>}
          <label htmlFor={`${id}-date`} className="pt-1.5 text-sm font-semibold text-ink">
            {t('dateLabel')}
          </label>
          <input
            ref={dateRef}
            id={`${id}-date`}
            name="deadline"
            type="date"
            min={today}
            max={DAY_RANGE.max}
            className="h-12 w-full max-w-64 rounded-lg border border-outline bg-surface px-3.5 text-base text-ink"
            {...describedField(dateError, `${id}-date-error`, `${id}-date-hint`)}
          />
          <p id={`${id}-date-hint`} className="text-[13px] leading-6 text-ink">
            {t('dateHint')}
          </p>
          <FieldError id={`${id}-date-error`} error={dateError} />
          <div className="flex flex-wrap gap-2.5 pt-2">
            <button type="submit" disabled={isPending} className={primaryButtonClass}>
              {isPending ? tCommon('working') : t('save')}
            </button>
            <button type="button" disabled={isPending} className={secondaryButtonClass} onClick={() => go('ask')}>
              {tFinish('cancel')}
            </button>
          </div>
          <FormError error={dateError ? null : error} />
        </form>
      )}
    </section>
  )
}
