import Link from 'next/link'
import type { CSSProperties, ReactNode } from 'react'
import { getTranslations } from 'next-intl/server'
import { TEACHERS_PATH } from '@/lib/contact'

// What the two landing pages share (2026-12-31): / for students
// (landing.tsx) and /teachers (app/teachers/page.tsx). Both sit in a
// .landing wrapper, which switches every animation off under reduced motion.

export function rise(delay: number, duration = 0.7): CSSProperties {
  return { animation: `lp-rise ${duration}s ease ${delay}s both` }
}

export const body = 'text-ink'
export const card = 'rounded-lg border border-border bg-surface'
export const section = 'mx-auto w-full max-w-[1440px] border-t border-border px-5 py-12 lg:px-[120px] lg:py-24'
export const primaryCta =
  'btn inline-flex h-[52px] items-center justify-center rounded-full bg-accent px-7 text-base font-semibold whitespace-nowrap text-white'
export const inlineLink = 'font-semibold text-accent-text underline underline-offset-4'

export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="mb-3 font-meta text-[13px] tracking-[0.04em] text-muted lg:text-sm" style={rise(0.1, 0.6)}>
      {children}
    </p>
  )
}

export function SectionHeading({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h2 id={id} className="font-heading text-[26px] leading-[1.45] font-bold lg:text-4xl lg:leading-[1.4]" style={rise(0.2, 0.6)}>
      {children}
    </h2>
  )
}

export function StepNumber({ n }: { n: string }) {
  return (
    <span className="inline-flex size-[42px] items-center justify-center rounded-full border-[1.5px] border-accent-text font-meta text-[15px] text-accent-text">
      {n}
    </span>
  )
}

// 「学生の方 / 先生の方」 at the top of both pages.
export async function AudienceSwitch({ current }: { current: 'student' | 'teacher' }) {
  const t = await getTranslations('landing.audience')
  const options = [
    ['student', '/'],
    ['teacher', TEACHERS_PATH],
  ] as const
  return (
    <nav aria-label={t('label')} className="mx-auto w-full max-w-[1440px] px-5 pt-6 lg:px-[120px] lg:pt-10">
      <ul className="flex rounded-full border border-border bg-surface p-1 sm:inline-flex">
        {options.map(([who, href]) => (
          <li key={who} className="flex-1 sm:flex-none">
            <Link
              href={href}
              aria-current={who === current ? 'page' : undefined}
              className={`flex min-h-11 items-center justify-center rounded-full px-6 text-[15px] whitespace-nowrap ${
                who === current ? 'bg-ink font-bold text-page-bg' : 'font-medium text-ink hover:bg-surface-container'
              }`}
            >
              {t(who)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

// A titled list of what is, or isn't, visible. The stamp is decoration.
export function DataCard({
  title,
  stamp,
  stampClass,
  stampAnimation,
  items,
  delay,
}: {
  title: string
  stamp: string
  stampClass: string
  stampAnimation: string
  items: string[]
  delay: number
}) {
  return (
    <div className={`${card} relative overflow-hidden p-6 lg:p-8`} style={rise(delay)}>
      <span
        aria-hidden
        className={`absolute top-[22px] right-5 rounded-lg border-2 px-3 py-1 font-meta text-[15px] font-bold tracking-[0.12em] lg:top-[26px] lg:right-7 ${stampClass}`}
        style={{ animation: stampAnimation }}
      >
        {stamp}
      </span>
      <h3 className="mb-4 pr-[110px] font-heading text-xl font-bold lg:text-[22px]">{title}</h3>
      <ul className={`list-disc pl-[1.2em] text-base leading-[1.85] ${body}`}>
        {items.map((item) => (
          <li key={item} className="mb-2 last:mb-0">
            {item}
          </li>
        ))}
      </ul>
    </div>
  )
}

export type FaqItem = { q: string; a: ReactNode }

export function Faq({ id, eyebrow, heading, items }: { id: string; eyebrow: string; heading: string; items: FaqItem[] }) {
  return (
    <section aria-labelledby={id} className={`${section} grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.6fr)] lg:items-start lg:gap-[72px]`}>
      <div>
        <Eyebrow>{eyebrow}</Eyebrow>
        <SectionHeading id={id}>{heading}</SectionHeading>
      </div>
      <div className="lp-faq border-t border-border" style={rise(0.3, 0.6)}>
        {items.map(({ q, a }, i) => (
          <details key={q} open={i === 0} className="border-b border-border">
            <summary className="flex min-h-[68px] cursor-pointer list-none items-center justify-between gap-4 py-3 font-heading text-lg leading-[1.5] font-bold lg:text-xl">
              {q}
              <svg aria-hidden width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="lp-faq-icon shrink-0 transition-transform duration-200">
                <path d="M9 3v12M3 9h12" />
              </svg>
            </summary>
            <p className={`mb-5 pr-[34px] text-base leading-[1.85] ${body}`}>{a}</p>
          </details>
        ))}
      </div>
    </section>
  )
}

export function Closing({ heading, text, cta, href }: { heading: string; text: string; cta: string; href: string }) {
  return (
    <section
      aria-labelledby="closing-heading"
      className="relative mx-5 mb-12 flex flex-col gap-6 rounded-lg border border-border bg-surface px-[22px] py-7 lg:mx-auto lg:mb-24 lg:w-[calc(100%-240px)] lg:max-w-[1200px] lg:flex-row lg:items-center lg:justify-between lg:gap-12 lg:px-16 lg:py-14"
      style={rise(0.2)}
    >
      <svg aria-hidden width="170" height="80" viewBox="0 0 170 80" fill="none" className="absolute -top-9 right-12 hidden overflow-visible lg:block">
        <path d="M4 74 C 40 78, 58 42, 94 50 S 132 52, 144 28" className="stroke-muted" strokeWidth="1.5" strokeDasharray="4 6" strokeLinecap="round" />
        <g style={{ transformBox: 'fill-box', transformOrigin: 'center', animation: 'none' }}>
          <path d="M140 24 L168 8 L156 34 L150 26 Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" style={{ fill: 'var(--surface)' }} />
          <path d="M150 26 L168 8" stroke="currentColor" strokeWidth="1.5" />
        </g>
      </svg>
      <div>
        <h2 id="closing-heading" className="font-heading text-2xl leading-[1.4] font-bold lg:text-[32px]">
          {heading}
        </h2>
        <p className={`mt-3 max-w-[640px] text-base leading-[1.85] ${body}`}>{text}</p>
      </div>
      <Link href={href} className={`${primaryCta} w-full shrink-0 lg:w-auto`}>
        {cta}
      </Link>
    </section>
  )
}
