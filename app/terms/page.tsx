import type { Metadata } from 'next'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { getLocale, getTranslations } from 'next-intl/server'
import { CONTACT_EMAIL, LEGAL_PATH, PRICING_PATH, PRIVACY_POLICY_PATH } from '@/lib/contact'

// 利用規約 (terms of service), public and in both languages. A DRAFT of
// 2026-12-17 for the author or an adviser to review: no effective date yet.
// Section 3 holds the class plans' payment terms (2026-12-18), which must agree
// with /pricing and /legal. It must agree with the privacy policy (app/privacy): where
// they overlap (who sees what, deletion, research, Google), the terms point
// there instead of repeating it.

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('metadata')
  return {
    title: t('termsTitle'),
    robots: { index: true, follow: true },
    alternates: { canonical: '/terms' },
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

// Each list's items, in order, as keys of the terms messages.
const LISTS = {
  account: ['account1', 'account2', 'account3', 'account4', 'account5'],
  price: ['price1', 'price2', 'price3', 'price4', 'price5', 'price6', 'price7'],
  prohibited: [
    'prohibited1',
    'prohibited2',
    'prohibited3',
    'prohibited4',
    'prohibited5',
    'prohibited6',
    'prohibited7',
    'prohibited8',
    'prohibited9',
  ],
  content: ['content1', 'content2', 'content3'],
  team: ['team1', 'team2', 'team3'],
  google: ['google1', 'google2', 'google3', 'google4'],
  change: ['change1', 'change2', 'change3'],
  leave: ['leave1', 'leave2'],
  liability: ['liability1', 'liability2', 'liability3'],
} as const

export default async function TermsPage() {
  const [t, locale] = await Promise.all([getTranslations('terms'), getLocale()])
  const bodyText = locale === 'ja' ? 'text-base leading-[1.95]' : 'text-[17px] leading-[1.75]'
  const privacyLink = (chunks: ReactNode) => (
    <Link href={PRIVACY_POLICY_PATH} className={mail}>
      {chunks}
    </Link>
  )
  const pricingLink = (chunks: ReactNode) => (
    <Link href={PRICING_PATH} className={mail}>
      {chunks}
    </Link>
  )
  const legalLink = (chunks: ReactNode) => (
    <Link href={LEGAL_PATH} className={mail}>
      {chunks}
    </Link>
  )
  const items = (prefix: keyof typeof LISTS) => (
    <ul className={list}>
      {LISTS[prefix].map((key) => (
        <li key={key}>{t.rich(key, { privacy: privacyLink, pricing: pricingLink, legal: legalLink })}</li>
      ))}
    </ul>
  )

  return (
    <article className={`mx-auto w-full max-w-[760px] px-5 pt-12 pb-16 text-ink lg:px-0 lg:pt-[88px] lg:pb-28 ${bodyText}`}>
      <p className="mb-3 font-meta text-sm text-muted">{t('draftDate')}</p>
      <h1 className="font-heading text-[34px] leading-[1.35] font-bold text-ink lg:text-[42px]">{t('title')}</h1>
      <p className="mt-6 rounded-lg border border-border bg-surface px-5 py-4">
        <strong className="font-semibold">{t('draftLabel')}</strong>
        {(locale === 'ja' ? '' : ' ') + t('draftNote')}
      </p>
      <p className="mt-6">{t('intro')}</p>

      <H2>{t('aboutHeading')}</H2>
      <p>{t.rich('aboutText', { privacy: privacyLink })}</p>

      <H2>{t('accountHeading')}</H2>
      {items('account')}

      <H2>{t('priceHeading')}</H2>
      {items('price')}

      <H2>{t('prohibitedHeading')}</H2>
      <p className="mb-3">{t('prohibitedIntro')}</p>
      {items('prohibited')}
      <p className="mt-3">{t('academicNote')}</p>

      <H2>{t('contentHeading')}</H2>
      {items('content')}

      <H2>{t('teamHeading')}</H2>
      {items('team')}

      <H2>{t('googleHeading')}</H2>
      {items('google')}

      <H2>{t('changeHeading')}</H2>
      {items('change')}

      <H2>{t('leaveHeading')}</H2>
      {items('leave')}

      <H2>{t('liabilityHeading')}</H2>
      {items('liability')}

      <H2>{t('termsChangeHeading')}</H2>
      <p>{t('termsChangeText')}</p>

      <H2>{t('lawHeading')}</H2>
      <p>{t('lawText')}</p>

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
