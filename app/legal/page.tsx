import type { Metadata } from 'next'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { getLocale, getTranslations } from 'next-intl/server'
import { CLASS_PLAN_PRICE_YEN } from '@/lib/class-plan'
import { CONTACT_EMAIL, PRICING_PATH } from '@/lib/contact'
import { SELLER_NAME, sellerReady } from '@/lib/legal'
import { cardPaymentsEnabled } from '@/lib/stripe-checkout'

// 特定商取引法に基づく表記, public and in both languages: the items the Act
// requires for the paid class plans (0057, 0058). The seller's name comes from
// SELLER_NAME (lib/legal.ts); if that is ever empty the page says it is not
// finished, and a live Stripe key turns no card button on. Address and phone
// are "disclosed on request", which the Act allows when the page says how to
// ask. The refund rule is pricing.refundText, the same words as /pricing.

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('metadata')
  return {
    title: { absolute: t('legalTitle') },
    robots: { index: true, follow: true },
    alternates: { canonical: '/legal' },
  }
}

const mail = 'text-accent-text underline underline-offset-4'

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="border-b border-border py-4 sm:grid sm:grid-cols-[13em_minmax(0,1fr)] sm:gap-6">
      <dt className="font-semibold text-ink">{label}</dt>
      <dd className="mt-1 sm:mt-0">{children}</dd>
    </div>
  )
}

export default async function LegalPage() {
  const [t, tp, locale] = await Promise.all([getTranslations('legal'), getTranslations('pricing'), getLocale()])
  const bodyText = locale === 'ja' ? 'text-base leading-[1.95]' : 'text-[17px] leading-[1.75]'
  const ready = sellerReady()
  const seller = ready ? SELLER_NAME : t('sellerPending')
  const email = (
    <a href={`mailto:${CONTACT_EMAIL}`} className={mail}>
      {CONTACT_EMAIL}
    </a>
  )

  return (
    <article className={`mx-auto w-full max-w-[760px] px-5 pt-12 pb-16 text-ink lg:px-0 lg:pt-[88px] lg:pb-28 ${bodyText}`}>
      <h1 className="font-heading text-[34px] leading-[1.35] font-bold text-ink lg:text-[42px]">{t('title')}</h1>
      {!ready && (
        <p className="mt-6 rounded-lg border border-border bg-surface px-5 py-4">
          <strong className="font-semibold">{t('draftLabel')}</strong>
          {(locale === 'ja' ? '' : ' ') + t('draftNote')}
        </p>
      )}
      <p className="mt-6">{t('intro')}</p>

      <dl className="mt-10 border-t border-border">
        <Row label={t('sellerLabel')}>{seller}</Row>
        <Row label={t('managerLabel')}>{seller}</Row>
        <Row label={t('addressLabel')}>{t('onRequest')}</Row>
        <Row label={t('phoneLabel')}>{t('onRequest')}</Row>
        <Row label={t('emailLabel')}>{email}</Row>
        <Row label={t('priceLabel')}>
          {t.rich('priceValue', {
            price: CLASS_PLAN_PRICE_YEN,
            pricing: (chunks) => (
              <Link href={PRICING_PATH} className={mail}>
                {chunks}
              </Link>
            ),
          })}
        </Row>
        <Row label={t('extraLabel')}>{t('extraValue')}</Row>
        <Row label={t('paymentLabel')}>
          {t('paymentValue')}
          {!cardPaymentsEnabled() && t('paymentCardSoon')}
        </Row>
        <Row label={t('timingLabel')}>{t('timingValue')}</Row>
        <Row label={t('deliveryLabel')}>{t('deliveryValue')}</Row>
        <Row label={t('renewalLabel')}>{t('renewalValue')}</Row>
        <Row label={t('refundLabel')}>{tp('refundText')}</Row>
        <Row label={t('envLabel')}>{t('envValue')}</Row>
      </dl>

      <p className="mt-14">
        <Link href="/" className="inline-flex min-h-11 items-center font-semibold text-accent-text underline underline-offset-4">
          {t('back')}
        </Link>
      </p>
    </article>
  )
}
