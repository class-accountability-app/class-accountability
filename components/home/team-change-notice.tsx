'use client'

import { useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import type { ErrorKey } from '@/lib/errors'
import type { OldTeam } from '@/lib/team-change'
import { trySend } from '@/lib/try-send'
import { FormError } from '@/components/form-errors'
import { focusHeading } from '@/components/use-step-focus'
import { secondaryButtonClass } from '@/components/buttons'
import { seenTeamChange } from '@/app/team-change-actions'

// 「先生がチームを変更しました」 (0075): a student the teacher moved, took out of
// a team or put into one finds another team's project on Home. This says so
// once, on whichever device they look first. From the teacher: Country Rubble.
export function TeamChangeNotice({
  classId,
  className,
  oldTeam,
  mates,
  hasTexts,
  focusAfter,
}: {
  classId: string
  className: string
  oldTeam: OldTeam
  /** The others in the team now, or null without a team. */
  mates: string[] | null
  /** Something written in Study Pods stayed behind in the old team. */
  hasTexts: boolean
  focusAfter: string
}) {
  const t = useTranslations('home.teamChange')
  const tCommon = useTranslations('common')
  const [dismissed, setDismissed] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)
  if (dismissed) return null

  return (
    <section aria-labelledby={`team-change-${classId}`} className="rule-card tint-rubble flex flex-col gap-2 px-5 py-5">
      <h2 id={`team-change-${classId}`} className="font-heading text-[17px] leading-7 font-bold text-ink">
        {t(oldTeam === 'none' && mates ? 'titleNew' : 'title')}
      </h2>
      <p className="text-sm leading-7 text-ink [overflow-wrap:anywhere]">
        {mates === null
          ? t('nowNone', { className })
          : mates.length === 0
            ? t('nowAlone', { className })
            : t('nowWith', { className, names: mates.join(tCommon('listSeparator')) })}
      </p>
      {oldTeam !== 'none' && <p className="text-sm leading-7 text-ink">{t(oldTeam)}</p>}
      {oldTeam === 'stays' && hasTexts && <p className="text-sm leading-7 text-ink">{t('texts')}</p>}
      <div className="flex flex-wrap gap-2.5 pt-1">
        <button
          type="button"
          disabled={isPending}
          className={secondaryButtonClass}
          onClick={() =>
            startTransition(async () => {
              setError(null)
              const result = await trySend(seenTeamChange(classId))
              if (result.error) return setError(result.error)
              setDismissed(true)
              focusHeading(focusAfter)
            })
          }
        >
          {isPending ? tCommon('working') : t('ok')}
        </button>
      </div>
      <FormError error={error} />
    </section>
  )
}
