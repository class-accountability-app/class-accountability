'use client'

import { useId, useState, useTransition } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import type { Locale } from '@/i18n/config'
import type { ErrorKey } from '@/lib/errors'
import { DAY_RANGE, formatDate } from '@/lib/date'
import { MILESTONE_TITLE_MAX, isMilestoneInput } from '@/lib/planning'
import { trySend } from '@/lib/try-send'
import { ConfirmDelete } from '@/components/confirm-delete'
import { FormError } from '@/components/form-errors'
import { primaryButtonClass } from '@/components/buttons'
import { useTeacherActions } from '@/components/teacher/teacher-actions'

export type MilestoneStatus = {
  milestone_id: string
  title: string
  due: string
  target_percent: number
  teams: number
  reached: number
}

// 目安 (0038): the organizer's checkpoints ("by 11/20, 30% done"). Every team
// sees the next one on its board; here the organizer sees how many teams have
// reached each, never which ones.
export function MilestoneManager({ classId, milestones }: { classId: string; milestones: MilestoneStatus[] }) {
  const t = useTranslations('planning')
  const tCommon = useTranslations('common')
  const locale = useLocale() as Locale
  const id = useId()
  const { addMilestone, deleteMilestone, refresh } = useTeacherActions()
  const [title, setTitle] = useState('')
  const [due, setDue] = useState('')
  const [percent, setPercent] = useState('')
  const [error, setError] = useState<ErrorKey | null>(null)
  const [isPending, startTransition] = useTransition()
  const ok = isMilestoneInput(title, due, Number(percent))

  function run(action: () => Promise<{ error: ErrorKey | null }>, after?: () => void) {
    setError(null)
    startTransition(async () => {
      const result = await trySend(action())
      if (result.error) {
        setError(result.error)
        return
      }
      after?.()
      refresh()
    })
  }

  const field = 'h-11 rounded-lg border border-outline bg-surface px-3 text-base text-ink'

  return (
    <section aria-labelledby={`${id}-heading`} className="rule-card flex w-full flex-col gap-3 px-5 py-5">
      <h2 id={`${id}-heading`} className="font-heading text-xl font-bold text-ink">
        {t('milestonesHeading')}
      </h2>
      <p className="text-[13px] leading-6 text-muted">{t('milestonesWhy')}</p>
      {milestones.length > 0 && (
        <ul className="flex flex-col">
          {milestones.map((m) => (
            <li key={m.milestone_id} className="flex flex-col border-t border-dashed border-border py-2">
              <div>
                <p className="text-[15px] font-semibold text-ink [overflow-wrap:anywhere]">{m.title}</p>
                <p className="font-meta text-xs text-muted">
                  {t('milestoneLine', { date: formatDate(m.due, locale), percent: m.target_percent })} ·{' '}
                  {t('milestoneReached', { reached: m.reached, teams: m.teams })}
                </p>
              </div>
              <ConfirmDelete
                label={t('milestoneDelete')}
                title={t('milestoneDeleteTitle', { title: m.title })}
                body={t('milestoneDeleteBody')}
                confirm={t('milestoneDeleteYes')}
                onDelete={() => deleteMilestone(classId, m.milestone_id)}
                onDone={refresh}
              />
            </li>
          ))}
        </ul>
      )}
      <label htmlFor={`${id}-title`} className="text-sm font-semibold text-ink">
        {t('milestoneTitleLabel')}
      </label>
      <input
        id={`${id}-title`}
        value={title}
        maxLength={MILESTONE_TITLE_MAX}
        placeholder={t('milestoneTitleExample')}
        onChange={(e) => setTitle(e.target.value)}
        className={field}
      />
      <div className="flex flex-wrap gap-3">
        <div className="flex min-w-40 flex-1 flex-col gap-1">
          <label htmlFor={`${id}-due`} className="text-sm font-semibold text-ink">
            {t('milestoneDueLabel')}
          </label>
          <input id={`${id}-due`} type="date" max={DAY_RANGE.max} value={due} onChange={(e) => setDue(e.target.value)} className={field} />
        </div>
        <div className="flex w-28 flex-col gap-1">
          <label htmlFor={`${id}-percent`} className="text-sm font-semibold text-ink">
            {t('milestonePercentLabel')}
          </label>
          <input
            id={`${id}-percent`}
            inputMode="numeric"
            value={percent}
            onChange={(e) => setPercent(e.target.value.replace(/[^0-9]/g, ''))}
            className={field}
          />
        </div>
      </div>
      <FormError error={error} />
      <button
        type="button"
        disabled={isPending || !ok}
        className={`${primaryButtonClass} self-start`}
        onClick={() =>
          run(
            () => addMilestone(classId, title, due, Number(percent)),
            () => {
              setTitle('')
              setDue('')
              setPercent('')
            }
          )
        }
      >
        {isPending ? tCommon('working') : t('milestoneAdd')}
      </button>
    </section>
  )
}
