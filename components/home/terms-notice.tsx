'use client'

import Link from 'next/link'
import { useState, useSyncExternalStore } from 'react'
import { useTranslations } from 'next-intl'
import { secondaryButtonClass } from '@/components/buttons'
import { PRIVACY_POLICY_PATH, TERMS_PATH } from '@/lib/contact'

// A one-time notice on Home (2026-12-19): the 利用規約 apply from 1 January
// 2027. People who signed up before the terms existed never saw the login
// page's consent line, so they are told here once. Dismissal lives in this
// device's localStorage, like the teacher-view notice; the page decides with
// showTermsNotice (lib/terms-notice.ts) whether to render it at all.
const SEEN_KEY = 'sp-notice-terms-2027'
const noSubscribe = () => () => {}

function readSeen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === '1'
  } catch {
    return false
  }
}

export function TermsNotice({ effectiveLabel }: { effectiveLabel: string }) {
  const t = useTranslations('termsNotice')
  // Hidden on the server and in the first render, so hydration matches and
  // nothing flashes for someone who already dismissed it.
  const seen = useSyncExternalStore(noSubscribe, readSeen, () => true)
  // Kept apart from storage: in private mode the button still hides it.
  const [dismissed, setDismissed] = useState(false)
  if (seen || dismissed) return null

  return (
    <section aria-labelledby="terms-notice" className="rule-card flex flex-col gap-2 px-5 py-5">
      <h2 id="terms-notice" className="font-heading text-[17px] leading-7 font-bold text-ink">
        {t('title')}
      </h2>
      <p className="text-sm leading-7 text-ink">{t('body', { date: effectiveLabel })}</p>
      <p className="text-sm leading-7 text-ink">{t('students')}</p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pt-1">
        <button
          type="button"
          className={secondaryButtonClass}
          onClick={() => {
            try {
              localStorage.setItem(SEEN_KEY, '1')
            } catch {
              // Private mode: the notice shows again next time.
            }
            setDismissed(true)
          }}
        >
          {t('ok')}
        </button>
        <Link href={TERMS_PATH} className="inline-flex min-h-11 items-center text-sm font-semibold text-ink underline underline-offset-4">
          {t('terms')}
        </Link>
        <Link href={PRIVACY_POLICY_PATH} className="inline-flex min-h-11 items-center text-sm font-semibold text-ink underline underline-offset-4">
          {t('privacy')}
        </Link>
      </div>
    </section>
  )
}
