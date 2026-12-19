'use client'

import { useId, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { ErrorKey } from '@/lib/errors'
import { FormError } from '@/components/form-errors'
import { primaryButtonClass, secondaryButtonClass } from '@/components/buttons'
import { CLASS_PLAN_PRICE_YEN } from '@/lib/class-plan'
import { becomeOrganizer } from './actions'

// 設定's 「授業で使う（先生の方）」 (0059): anyone who teaches registers
// themselves. A confirm step says what changes before anything is saved;
// after saving, the class list's create form opens.
export const TEACHER_ROW_ID = 'teacher'

export function TeacherRow({ registered }: { registered: boolean }) {
  const t = useTranslations('settings.teacher')
  const router = useRouter()
  const titleId = useId()
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<ErrorKey | null>(null)
  const [isPending, startTransition] = useTransition()

  if (registered) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm leading-7 text-ink">{t('done')}</p>
        <Link href="/classes#create-class" className={`${secondaryButtonClass} self-start`}>
          ＋ {t('createLink')}
        </Link>
      </div>
    )
  }

  if (!confirming) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm leading-7 text-muted">{t('intro')}</p>
        <button type="button" className={`${secondaryButtonClass} self-start`} onClick={() => setConfirming(true)}>
          {t('open')}
        </button>
      </div>
    )
  }

  return (
    <div role="group" aria-labelledby={titleId} className="flex flex-col gap-3">
      <h3 id={titleId} className="text-[15px] font-semibold text-ink">
        {t('confirmTitle')}
      </h3>
      <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm leading-6 text-ink">
        <li>{t('pointCreate')}</li>
        <li>{t('pointSee')}</li>
        <li>{t('pointPlan', { price: CLASS_PLAN_PRICE_YEN })}</li>
        <li>{t('pointStudent')}</li>
      </ul>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={isPending}
          className={primaryButtonClass}
          onClick={() =>
            startTransition(async () => {
              setError(null)
              const result = await becomeOrganizer()
              if (result.error) {
                setError(result.error)
                return
              }
              router.push('/classes#create-class')
            })
          }
        >
          {t('confirm')}
        </button>
        <button type="button" disabled={isPending} className={secondaryButtonClass} onClick={() => setConfirming(false)}>
          {t('cancel')}
        </button>
      </div>
      <FormError error={error} />
    </div>
  )
}
