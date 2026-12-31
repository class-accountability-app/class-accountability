import Link from 'next/link'
import type { CSSProperties, ReactNode } from 'react'
import { getLocale, getTranslations } from 'next-intl/server'
import { CLASS_PLAN_PRICE_YEN } from '@/lib/class-plan'
import { PRICING_PATH, PRIVACY_POLICY_PATH, TEACHERS_PATH } from '@/lib/contact'
import { STUDENT_START_PATH } from '@/lib/first-run'
import { Demo } from './demo'
import { AudienceSwitch, body, card, Closing, DataCard, Eyebrow, Faq, inlineLink, primaryCta, rise, section, SectionHeading, StepNumber } from './parts'

// The public landing page at / for logged-out visitors: the students' page
// (the teachers' is /teachers; ./parts holds what both use), from
// docs/mockups/phase1/16-landing-desktop.dc.html (1440) and
// 16-landing-mobile.dc.html (390). One responsive page: phone first, the
// desktop grid from lg up. Header, <main> and footer come from the root
// layout. All motion is CSS; under reduced motion none of it runs (see
// .landing in globals.css). Opening (2026-11-16, the author's ask): the hero's
// lines rise in turn, the demo board launches into place, then a Penna
// highlight sweeps under the last headline line.

function draw(duration: number, delay: number, easing = 'ease'): CSSProperties {
  return { animation: `lp-draw ${duration}s ${easing} ${delay}s forwards` }
}

export async function Landing({ accountDeleted = false }: { accountDeleted?: boolean }) {
  const [t, locale] = await Promise.all([getTranslations('landing'), getLocale()])

  return (
    <div className="landing flex flex-col overflow-x-clip text-ink">
      {/* After 設定 → アカウントを削除 (lib/contact ACCOUNT_DELETED_PATH). */}
      {accountDeleted && (
        <div className="mx-auto w-full max-w-[1440px] px-5 pt-6 lg:px-[120px]">
          <p
            role="status"
            className="rounded-lg border border-accent-text bg-surface px-4 py-3 text-[15px] font-semibold text-ink"
          >
            {t('accountDeleted')}
          </p>
        </div>
      )}
      <AudienceSwitch current="student" />

      {/* Hero */}
      <section
        aria-labelledby="landing-title"
        className="relative mx-auto grid w-full max-w-[1440px] grid-cols-[minmax(0,1fr)] gap-10 px-5 pt-9 pb-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-center lg:gap-[72px] lg:px-[120px] lg:pt-16 lg:pb-28"
      >
        <div>
          <p className="mb-4 font-meta text-[13px] tracking-[0.04em] text-muted lg:mb-5 lg:text-sm" style={rise(0.1)}>
            {t('hero.eyebrow')}
          </p>
          <h1 id="landing-title" className="font-heading text-[31px] leading-[1.5] font-bold lg:text-[50px] lg:leading-[1.45]" style={rise(0.2)}>
            {t('hero.titleLine1')}
            <br />
            {t('hero.titleLine2')}
            {/* Japanese breaks before the last line; English flows on, as in the design. */}
            {locale === 'ja' ? <br /> : ' '}
            <span className="lp-mark text-accent-text">{t('hero.titleLine3')}</span>
          </h1>
          <p className={`mt-6 max-w-[560px] text-base leading-[1.9] lg:mt-7 lg:text-lg ${body}`} style={rise(0.35)}>
            {t('hero.body')}
          </p>
          <div className="mt-7 flex flex-col gap-3 lg:mt-10 lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-5 lg:gap-y-3" style={rise(0.5)}>
            <Link href={STUDENT_START_PATH} className={`${primaryCta} w-full lg:w-auto`}>
              {t('hero.cta')}
            </Link>
            <a href="#how" className="inline-flex min-h-11 items-center self-center font-semibold whitespace-nowrap text-accent-text underline underline-offset-4 lg:ml-3 lg:self-auto">
              {t('hero.how')}
            </a>
          </div>
          <p className="mt-4 font-meta text-[13px] text-muted lg:mt-5" style={rise(0.6)}>
            {t('hero.ctaHint')}
          </p>
        </div>
        <Demo />
      </section>

      {/* How it works */}
      <section id="how" aria-labelledby="how-heading" className={`${section} scroll-mt-4`}>
        <Eyebrow>{t('steps.eyebrow')}</Eyebrow>
        <SectionHeading id="how-heading">{t('steps.heading')}</SectionHeading>
        <ol className="mt-8 grid gap-4 lg:mt-12 lg:grid-cols-3 lg:gap-6">
          {(
            [
              ['01', t('steps.step1Title'), t('steps.step1Body'), <StepOneArt key="a" />, 0.3],
              ['02', t('steps.step2Title'), t('steps.step2Body'), <StepTwoArt key="b" />, 0.45],
              ['03', t('steps.step3Title'), t('steps.step3Body'), <StepThreeArt key="c" />, 0.6],
            ] as const
          ).map(([n, title, text, art, delay]) => (
            <li key={n} className={`${card} flex flex-col gap-3.5 p-6 lg:p-8`} style={rise(delay)}>
              <div className="flex h-14 items-center justify-between">
                <StepNumber n={n} />
                {art}
              </div>
              <h3 className="font-heading text-xl font-bold lg:text-[22px]">{title}</h3>
              <p className={`text-base leading-[1.85] ${body}`}>{text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* What the pod sees */}
      <section aria-labelledby="features-heading" className={section}>
        <Eyebrow>{t('features.eyebrow')}</Eyebrow>
        <SectionHeading id="features-heading">{t('features.heading')}</SectionHeading>
        <p className={`mt-4 text-base leading-[1.85] lg:text-lg ${body}`} style={rise(0.3, 0.6)}>
          {t('features.body')}
        </p>
        <div className="mt-8 grid gap-4 lg:mt-12 lg:grid-cols-2 lg:gap-6">
          <Feature title={t('features.barTitle')} text={t('features.barBody')} delay={0.3}>
            <div className="flex h-16 flex-col justify-center gap-2.5">
              {[
                ['72%', '0s'],
                ['40%', '0.8s'],
              ].map(([w, d]) => (
                <div key={d} className="h-2 overflow-hidden rounded-full bg-primary-container">
                  <div
                    className="h-full origin-left rounded-full bg-accent"
                    style={{ width: w, animation: `lp-loopbar 3.2s ease-in-out ${d} infinite alternate` }}
                  />
                </div>
              ))}
            </div>
          </Feature>
          <Feature title={t('features.recentTitle')} text={t('features.recentBody')} delay={0.45}>
            <div className="flex h-16 items-center gap-7">
              <span className="flex items-center gap-2.5">
                <span
                  className="inline-flex size-7 items-center justify-center rounded-full border-[1.5px] border-status-active"
                  style={{ animation: 'lp-restamp 4.5s cubic-bezier(.2,1.4,.4,1) 0.5s infinite both' }}
                >
                  <span className="size-[9px] rounded-full bg-status-active" />
                </span>
                <span className={`font-meta text-[13px] ${body}`}>{t('features.activeLabel')}</span>
              </span>
              <span className="flex items-center gap-2.5">
                <span className="inline-flex size-7 items-center justify-center rounded-full border-[1.5px] border-status-stale">
                  <span className="size-[9px] rounded-full bg-status-stale" />
                </span>
                <span className={`font-meta text-[13px] ${body}`}>{t('features.staleLabel')}</span>
              </span>
            </div>
          </Feature>
          <Feature title={t('features.nudgeTitle')} text={t('features.nudgeBody')} delay={0.6}>
            <div className="flex h-16 items-center">
              <div
                className="rounded-lg border border-border bg-surface-container px-3.5 py-2.5 text-sm"
                
              >
                {t('features.nudgeSample')}
              </div>
            </div>
          </Feature>
          <Feature title={t('features.docsTitle')} text={t('features.docsBody')} delay={0.75}>
            <div className="flex h-16 items-center gap-4">
              <svg width="44" height="52" viewBox="0 0 44 52" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 2h26l10 10v38H4z" />
                <path d="M30 2v10h10" />
                {[
                  ['M11 22h22', '0s'],
                  ['M11 29h22', '0.3s'],
                  ['M11 36h14', '0.6s'],
                ].map(([d, delay]) => (
                  <path key={d} className="lp-draw" d={d} pathLength={1} style={{ animation: `lp-lines 3s ease-in-out ${delay} infinite alternate` }} />
                ))}
              </svg>
              <svg width="28" height="14" viewBox="0 0 28 14" fill="none" className="stroke-muted" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M2 7h22M18 2l6 5-6 5" />
              </svg>
              <span className="font-meta text-[15px]">{t('features.docsCount')}</span>
              <span className="ml-auto">
              </span>
            </div>
          </Feature>
        </div>
      </section>

      {/* Shared and not shared */}
      <section aria-labelledby="data-heading" className={section}>
        <Eyebrow>{t('data.eyebrow')}</Eyebrow>
        <SectionHeading id="data-heading">{t('data.heading')}</SectionHeading>
        <div className="mt-8 grid gap-4 lg:mt-12 lg:grid-cols-2 lg:gap-6">
          <DataCard
            title={t('data.sharedTitle')}
            stamp={t('data.sharedStamp')}
            stampClass="border-status-active text-status-active"
            stampAnimation="lp-box-l 0.5s cubic-bezier(.2,1.4,.4,1) 0.9s both"
            items={[t('data.shared1'), t('data.shared2'), t('data.shared3'), t('data.shared4')]}
            delay={0.3}
          />
          <DataCard
            title={t('data.privateTitle')}
            stamp={t('data.privateStamp')}
            stampClass="border-accent-text text-accent-text"
            stampAnimation="lp-box 0.5s cubic-bezier(.2,1.4,.4,1) 1.1s both"
            items={[t('data.private1'), t('data.private2'), t('data.private3')]}
            delay={0.45}
          />
        </div>
        <p className="mt-8">
          <Link href={PRIVACY_POLICY_PATH} className="inline-flex min-h-11 items-center font-semibold text-accent-text underline underline-offset-4">
            {t('data.privacyLink')}
          </Link>
        </p>
      </section>

      <Faq
        id="faq-heading"
        eyebrow={t('faq.eyebrow')}
        heading={t('faq.heading')}
        items={[
          {
            q: t('faq.freeQ'),
            a: (
              <>
                {t('faq.freeA', { price: CLASS_PLAN_PRICE_YEN })}{' '}
                <Link href={PRICING_PATH} className={inlineLink}>
                  {t('faq.pricingLink')}
                </Link>
              </>
            ),
          },
          {
            q: t('faq.anyClassQ'),
            a: (
              <>
                {t('faq.anyClassA')}{' '}
                <Link href={TEACHERS_PATH} className={inlineLink}>
                  {t('faq.teachersLink')}
                </Link>
              </>
            ),
          },
          { q: t('faq.teacherQ'), a: t('faq.teacherA') },
          { q: t('faq.passwordQ'), a: t('faq.passwordA') },
          { q: t('faq.podSizeQ'), a: t('faq.podSizeA') },
          { q: t('faq.docsQ'), a: t('faq.docsA') },
        ]}
      />

      <Closing heading={t('closing.heading')} text={t('closing.body')} cta={t('closing.cta')} href={STUDENT_START_PATH} />
    </div>
  )
}

function Feature({ title, text, delay, children }: { title: string; text: string; delay: number; children: ReactNode }) {
  return (
    <div className={`${card} flex flex-col gap-4 p-6 lg:p-8`} style={rise(delay)}>
      <div aria-hidden>{children}</div>
      <h3 className="font-heading text-xl font-bold lg:text-[22px]">{title}</h3>
      <p className={`text-base leading-[1.85] ${body}`}>{text}</p>
    </div>
  )
}

const stroke = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

function StepOneArt() {
  return (
    <svg aria-hidden width="68" height="56" viewBox="0 0 68 56" {...stroke}>
      <rect className="lp-draw" x="14" y="4" width="46" height="48" rx="2" pathLength={1} style={draw(1, 0.6)} />
      <path className="lp-draw" d="M9 14h9M9 26h9M9 38h9" pathLength={1} style={draw(0.6, 1.2)} />
      <path className="lp-draw" d="M25 18h26M25 28h26M25 38h14" pathLength={1} style={draw(0.8, 1.4)} />
      <path className="lp-draw" d="M42 37l4 4 9-10" stroke="currentColor" strokeWidth="2.2" pathLength={1} style={draw(0.4, 2)} />
    </svg>
  )
}

function StepTwoArt() {
  return (
    <svg aria-hidden width="68" height="56" viewBox="0 0 68 56" {...stroke}>
      <ellipse cx="34" cy="30" rx="31" ry="23" stroke="currentColor" strokeDasharray="3 4" />
      <circle className="lp-draw" cx="22" cy="24" r="5" pathLength={1} style={draw(0.5, 0.9)} />
      <circle className="lp-draw" cx="34" cy="19" r="5" pathLength={1} style={draw(0.5, 1.1)} />
      <circle className="lp-draw" cx="46" cy="24" r="5" pathLength={1} style={draw(0.5, 1.3)} />
      <path className="lp-draw" d="M14 41 q8 -12 16 0 M26 36 q8 -12 16 0 M38 41 q8 -12 16 0" pathLength={1} style={draw(0.9, 1.5)} />
    </svg>
  )
}

function StepThreeArt() {
  return (
    <svg aria-hidden width="68" height="56" viewBox="0 0 68 56" {...stroke}>
      <path d="M6 44h50" />
      <path className="lp-draw" d="M6 44h32" stroke="currentColor" strokeWidth="4" pathLength={1} style={draw(1.2, 1.2, 'cubic-bezier(.3,.9,.3,1)')} />
      <path className="lp-draw" d="M58 44V8" pathLength={1} style={draw(0.5, 0.8)} />
      <path className="lp-draw" d="M58 10h-16l5 6-5 6h16" pathLength={1} style={draw(0.6, 1.3)} />
    </svg>
  )
}
