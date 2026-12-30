'use client'

import { useState, useTransition, type RefObject } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { ErrorKey } from '@/lib/errors'
import { FormError } from '@/components/form-errors'
import { primaryButtonClass, secondaryButtonClass } from '@/components/buttons'
import { CLASS_PLAN_PRICE_YEN } from '@/lib/class-plan'
import { becomeOrganizer } from '@/app/settings/actions'

// The one place an account becomes a teacher (0059): what changes, in four
// points, then the button. Nothing is saved before it is pressed. Used by
// 設定's row and by /start/teacher, right after a new teacher chose a name.
// Afterwards the class list's create form opens. The way out is a button in
// 設定 (onCancel) or a link (cancelHref).
export function RegisterTeacher({
  title,
  titleRef,
  titleId,
  cancelLabel,
  onCancel,
  cancelHref,
}: {
  title?: string
  titleRef?: RefObject<HTMLHeadingElement | null>
  titleId: string
  cancelLabel: string
  onCancel?: () => void
  cancelHref?: string
}) {
  const t = useTranslations('settings.teacher')
  const router = useRouter()
  const [error, setError] = useState<ErrorKey | null>(null)
  const [isPending, startTransition] = useTransition()

  return (
    <div role="group" aria-labelledby={titleId} className="flex flex-col gap-3">
      {title && (
        <h3 ref={titleRef} id={titleId} tabIndex={-1} className="text-[15px] font-semibold text-ink outline-none">
          {title}
        </h3>
      )}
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
        {cancelHref ? (
          <Link href={cancelHref} className={secondaryButtonClass}>
            {cancelLabel}
          </Link>
        ) : (
          <button type="button" disabled={isPending} className={secondaryButtonClass} onClick={onCancel}>
            {cancelLabel}
          </button>
        )}
      </div>
      <FormError error={error} />
    </div>
  )
}
