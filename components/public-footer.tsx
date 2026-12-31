'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { tokyoToday } from '@/lib/date'
import {
  CONTACT_EMAIL,
  LEGAL_PATH,
  PRICING_PATH,
  PRIVACY_POLICY_PATH,
  TEACHER_DEMO_BOARD_PATH,
  TEACHER_DEMO_PATH,
  TEACHER_DEMO_REPORT_PATH,
  TEACHERS_PATH,
  TERMS_PATH,
} from '@/lib/contact'

// The footer of the public pages: the landing page (logged out), the
// privacy policy, the terms, pricing, the 特商法 page and the teacher pages. Rendered by the root layout after <main>, so it is the
// page's contentinfo landmark.
const FOOTER_PAGES = new Set([
  PRIVACY_POLICY_PATH,
  TERMS_PATH,
  PRICING_PATH,
  LEGAL_PATH,
  TEACHERS_PATH,
  TEACHER_DEMO_PATH,
  TEACHER_DEMO_BOARD_PATH,
  TEACHER_DEMO_REPORT_PATH,
])

export function PublicFooter({ signedIn }: { signedIn: boolean }) {
  const t = useTranslations('publicFooter')
  const pathname = usePathname()
  const shown = FOOTER_PAGES.has(pathname) || (pathname === '/' && !signedIn)
  if (!shown) return null
  // The two landing pages lead to each other here (2026-12-31).
  const onTeachers = pathname === TEACHERS_PATH

  return (
    <footer className="mt-auto border-t border-border bg-surface">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-4 px-5 py-8 sm:flex-row sm:items-end sm:justify-between sm:px-10 sm:py-10">
        <div>
          <div className="font-heading text-xl font-semibold">Study Pods</div>
          <p className="mt-2 text-sm text-muted">{t('tagline')}</p>
        </div>
        <div className="flex flex-col gap-2 sm:items-end">
          <div className="flex flex-col text-sm sm:flex-row sm:flex-wrap sm:justify-end sm:gap-x-6">
            <Link
              href={onTeachers ? '/' : TEACHERS_PATH}
              className="inline-flex min-h-11 items-center text-accent-text underline underline-offset-4"
            >
              {t(onTeachers ? 'students' : 'teachers')}
            </Link>
            <Link
              href={PRIVACY_POLICY_PATH}
              className="inline-flex min-h-11 items-center text-accent-text underline underline-offset-4"
            >
              {t('privacy')}
            </Link>
            <Link
              href={TERMS_PATH}
              className="inline-flex min-h-11 items-center text-accent-text underline underline-offset-4"
            >
              {t('terms')}
            </Link>
            <Link
              href={PRICING_PATH}
              className="inline-flex min-h-11 items-center text-accent-text underline underline-offset-4"
            >
              {t('pricing')}
            </Link>
            <Link
              href={LEGAL_PATH}
              className="inline-flex min-h-11 items-center text-accent-text underline underline-offset-4"
            >
              {t('legal')}
            </Link>
            <span className="inline-flex min-h-11 flex-wrap items-center gap-x-1 text-ink">
              {t('contact')}
              <a href={`mailto:${CONTACT_EMAIL}`} className="text-accent-text underline underline-offset-4">
                {CONTACT_EMAIL}
              </a>
            </span>
          </div>
          <span className="font-meta text-xs text-muted">{t('copyright', { year: tokyoToday().slice(0, 4) })}</span>
        </div>
      </div>
    </footer>
  )
}
