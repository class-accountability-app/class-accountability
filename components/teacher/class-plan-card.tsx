'use client'

import { useId, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { ErrorKey } from '@/lib/errors'
import { CLASS_PLAN_PRICE_YEN, invoiceRequestHref, planView, type ClassPlanStatus } from '@/lib/class-plan'
import { FieldError } from '@/components/form-errors'
import { primaryButtonClass, secondaryButtonClass } from '@/components/buttons'
import { chooseFreeClass } from '@/app/classes/[classId]/organizer-actions'

// このクラスのプラン (0057), on the organizer's class page. Says in words
// whether the class is covered this semester and until when (olive), or that
// it takes no new students (Hudson), and offers the ways to cover it: this
// semester's free class, or an invoice by email. Students never see it.
export function ClassPlanCard({
  classId,
  className,
  status,
  termLabel,
  coveredUntilLabel,
}: {
  classId: string
  className: string
  status: ClassPlanStatus
  // Dates already formatted on the server (lib/date.ts).
  termLabel: string
  coveredUntilLabel: string | null
}) {
  const t = useTranslations('classPlan')
  const id = useId()
  const router = useRouter()
  const [error, setError] = useState<ErrorKey | null>(null)
  const [isPending, startTransition] = useTransition()
  const view = planView(status)

  function takeFree() {
    setError(null)
    startTransition(async () => {
      const result = await chooseFreeClass(classId)
      if (result.error) {
        setError(result.error)
        return
      }
      router.refresh()
    })
  }

  const invoiceHref = invoiceRequestHref(
    t('invoiceSubject', { name: className }),
    t('invoiceBody', { name: className, id: classId, term: termLabel })
  )

  return (
    <section
      aria-labelledby={`${id}-heading`}
      className={`rule-card flex w-full flex-col gap-3 px-5 py-5 ${view.covered ? 'tint-olive' : 'tint-hudson'}`}
    >
      <h2 id={`${id}-heading`} className="font-heading text-xl font-bold text-ink">
        {t('heading')}
      </h2>
      <p className="font-meta text-[13px] leading-6 text-ink">{t('term', { term: termLabel })}</p>
      <p className="text-sm leading-7 text-ink">
        {status.kind === null
          ? t('none')
          : t(status.kind, { date: coveredUntilLabel ?? '' })}
      </p>
      {view.canPay && (
        <>
          <p className="text-[13px] leading-6 text-ink">{t('price', { price: CLASS_PLAN_PRICE_YEN })}</p>
          {view.canUseFree && <p className="text-[13px] leading-6 text-ink">{t('freeAvailable')}</p>}
          <div className="flex flex-wrap gap-3">
            {view.canUseFree && (
              <button type="button" onClick={takeFree} disabled={isPending} className={primaryButtonClass}>
                {t('useFree')}
              </button>
            )}
            <a href={invoiceHref} className={view.canUseFree ? secondaryButtonClass : primaryButtonClass}>
              {t('invoice')}
            </a>
          </div>
          <p className="text-[13px] leading-6 text-ink">{t('invoiceHint')}</p>
          <FieldError id={`${id}-error`} error={error} />
        </>
      )}
    </section>
  )
}
