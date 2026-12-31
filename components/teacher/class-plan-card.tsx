'use client'

import { useId, useState, useTransition } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import type { ErrorKey } from '@/lib/errors'
import { CLASS_PLAN_PRICE_YEN, invoiceRequestHref, planView, type ClassPlanStatus } from '@/lib/class-plan'
import { LEGAL_PATH, TERMS_PATH } from '@/lib/contact'
import { trySend } from '@/lib/try-send'
import { FieldError } from '@/components/form-errors'
import { primaryButtonClass, secondaryButtonClass } from '@/components/buttons'
import { useTeacherActions } from '@/components/teacher/teacher-actions'

// このクラスのプラン (0057), on the organizer's class page. Says in words
// whether the class is covered this semester and until when (olive), or that
// it takes no new students (Hudson), and offers the ways to cover it: this
// semester's free class, a card payment on Stripe Checkout (0058, only once
// STRIPE_SECRET_KEY is set), or an invoice by email. Back from Stripe
// (`paidReturn`) before the webhook has landed, it says the payment is being
// confirmed. One filled button: the free class when it is available, else the
// card. Above the buttons it says what is bought, for how much, that nothing
// renews and the refund rule, with the terms and /legal (特商法's final
// confirmation, 2022). Students never see it.
export function ClassPlanCard({
  classId,
  className,
  status,
  termLabel,
  coveredUntilLabel,
  cardEnabled,
  paidReturn,
}: {
  classId: string
  className: string
  status: ClassPlanStatus
  // Dates already formatted on the server (lib/date.ts).
  termLabel: string
  coveredUntilLabel: string | null
  cardEnabled: boolean
  paidReturn: boolean
}) {
  const t = useTranslations('classPlan')
  const id = useId()
  const { chooseFreeClass, startCardPayment, refresh } = useTeacherActions()
  const [error, setError] = useState<ErrorKey | null>(null)
  const [isPending, startTransition] = useTransition()
  const view = planView(status)

  function takeFree() {
    setError(null)
    startTransition(async () => {
      const result = await trySend(chooseFreeClass(classId))
      if (result.error) {
        setError(result.error)
        return
      }
      refresh()
    })
  }

  function payByCard() {
    setError(null)
    startTransition(async () => {
      // On success the action sends the browser to Stripe.
      const result = await trySend(startCardPayment(classId))
      if (result.error) setError(result.error)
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
      {view.canPay && paidReturn && (
        <div role="status" className="flex flex-col gap-2 rounded-lg bg-surface px-3 py-2">
          <p className="text-sm leading-7 text-ink">{t('checking')}</p>
          <button type="button" onClick={refresh} className={secondaryButtonClass}>
            {t('reload')}
          </button>
        </div>
      )}
      {view.canPay && (
        <>
          <p className="text-[13px] leading-6 text-ink">{t('price', { price: CLASS_PLAN_PRICE_YEN })}</p>
          {view.canUseFree && <p className="text-[13px] leading-6 text-ink">{t('freeAvailable')}</p>}
          <div className="flex flex-col gap-1 rounded-lg bg-surface px-3 py-2 text-[13px] leading-6 text-ink">
            <p>{t('summary', { term: termLabel, price: CLASS_PLAN_PRICE_YEN })}</p>
            <p>{t('refund')}</p>
            <p>
              {t.rich('readFirst', {
                terms: (chunks) => (
                  <Link href={TERMS_PATH} className="text-accent-text underline underline-offset-4">
                    {chunks}
                  </Link>
                ),
                legal: (chunks) => (
                  <Link href={LEGAL_PATH} className="text-accent-text underline underline-offset-4">
                    {chunks}
                  </Link>
                ),
              })}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            {view.canUseFree && (
              <button type="button" onClick={takeFree} disabled={isPending} className={primaryButtonClass}>
                {t('useFree')}
              </button>
            )}
            {cardEnabled && (
              <button
                type="button"
                onClick={payByCard}
                disabled={isPending}
                aria-describedby={`${id}-card-hint`}
                className={view.canUseFree ? secondaryButtonClass : primaryButtonClass}
              >
                {t('payCard', { price: CLASS_PLAN_PRICE_YEN })}
              </button>
            )}
            <a
              href={invoiceHref}
              className={view.canUseFree || cardEnabled ? secondaryButtonClass : primaryButtonClass}
            >
              {t('invoice')}
            </a>
          </div>
          {cardEnabled && (
            <p id={`${id}-card-hint`} className="text-[13px] leading-6 text-ink">
              {t('payCardHint')}
            </p>
          )}
          <p className="text-[13px] leading-6 text-ink">{t('invoiceHint')}</p>
          <FieldError id={`${id}-error`} error={error} />
        </>
      )}
    </section>
  )
}
