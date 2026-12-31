import type { Metadata } from 'next'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { getLocale, getTranslations } from 'next-intl/server'
import type { Locale } from '@/i18n/config'
import { CLASS_PLAN_PRICE_YEN } from '@/lib/class-plan'
import { CONTACT_EMAIL, LEGAL_PATH, TERMS_PATH } from '@/lib/contact'
import { formatFullDate } from '@/lib/date'
import { LEGACY_FREE_UNTIL } from '@/lib/legal'
import { cardPaymentsEnabled } from '@/lib/stripe-checkout'

// 料金, public and in both languages (0057, 0058): students never pay; a
// teacher's first class each semester is free, further classes cost
// CLASS_PLAN_PRICE_YEN per semester. Must agree with the terms (section 3),
// /legal and the Plan card. Card payments are named as coming soon until
// STRIPE_SECRET_KEY is set (and, for a live key, SELLER_NAME).

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('metadata')
  return {
    title: { absolute: t('pricingTitle') },
    robots: { index: true, follow: true },
    alternates: { canonical: '/pricing' },
  }
}

function H2({ children }: { children: ReactNode }) {
  return (
    <h2 className="mt-12 mb-3 font-heading text-[22px] leading-[1.45] font-bold text-ink first-of-type:mt-14 lg:text-2xl">
      {children}
    </h2>
  )
}

const list = 'list-disc pl-[1.3em] space-y-1'
const mail = 'text-accent-text underline underline-offset-4'

export default async function PricingPage() {
  const [t, locale] = await Promise.all([getTranslations('pricing'), getLocale()])
  const bodyText = locale === 'ja' ? 'text-base leading-[1.95]' : 'text-[17px] leading-[1.75]'
  const price = { price: CLASS_PLAN_PRICE_YEN }
  const cardOpen = cardPaymentsEnabled()

  return (
    <article className={`mx-auto w-full max-w-[760px] px-5 pt-12 pb-16 text-ink lg:px-0 lg:pt-[88px] lg:pb-28 ${bodyText}`}>
      <h1 className="font-heading text-[34px] leading-[1.35] font-bold text-ink lg:text-[42px]">{t('title')}</h1>
      <p className="mt-6">{t('intro')}</p>

      <H2>{t('studentsHeading')}</H2>
      <p>{t('studentsText')}</p>

      <H2>{t('teachersHeading')}</H2>
      <ul className={list}>
        <li>{t('teachersFree')}</li>
        <li>
          <strong className="font-semibold">{t('teachersPaid', price)}</strong>
        </li>
        <li>{t('teachersAll')}</li>
        <li>{t('teachersOnce')}</li>
      </ul>

      <H2>{t('termHeading')}</H2>
      <p>{t('termText')}</p>
      <p className="mt-3">{t('legacyText', { date: formatFullDate(LEGACY_FREE_UNTIL, locale as Locale) })}</p>

      <H2>{t('noPlanHeading')}</H2>
      <p>{t('noPlanText')}</p>

      <H2>{t('howHeading')}</H2>
      <p>{t('howText')}</p>

      <H2>{t('payHeading')}</H2>
      <ul className={list}>
        <li>
          {t('payCard')}
          {!cardOpen && (
            <>
              {locale === 'ja' ? '' : ' '}
              <strong className="font-semibold">{t('payCardSoon')}</strong>
            </>
          )}
        </li>
        <li>{t('payInvoice')}</li>
        <li>{t('payLicense')}</li>
      </ul>

      <H2>{t('refundHeading')}</H2>
      <p>{t('refundText')}</p>
      <p className="mt-3">
        {t.rich('moreText', {
          terms: (chunks) => (
            <Link href={TERMS_PATH} className={mail}>
              {chunks}
            </Link>
          ),
          legal: (chunks) => (
            <Link href={LEGAL_PATH} className={mail}>
              {chunks}
            </Link>
          ),
        })}
      </p>

      <H2>{t('contactHeading')}</H2>
      <p>
        <a href={`mailto:${CONTACT_EMAIL}`} className={mail}>
          {CONTACT_EMAIL}
        </a>
      </p>

      <p className="mt-14">
        <Link href="/" className="inline-flex min-h-11 items-center font-semibold text-accent-text underline underline-offset-4">
          {t('back')}
        </Link>
      </p>
    </article>
  )
}
