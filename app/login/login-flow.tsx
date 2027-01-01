'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { PRIVACY_POLICY_PATH, TERMS_PATH } from '@/lib/contact'
import { loadLoginAttempt, type LoginAttempt } from '@/lib/auth/login-code'
import { safeNextPath } from '@/lib/auth/next-path'
import { clearAll } from '@/lib/local-draft'
import { clearQueue } from '@/lib/offline-log'
import { EmailStep } from './email-step'
import { CodeStep } from './code-step'

// The login screen. `universityOnly` is the sign-up switch (0056), read on
// the server: it picks the email hint and how a failed sign-up is explained.
export function LoginFlow({ universityOnly }: { universityOnly: boolean }) {
  const t = useTranslations('publicFooter')
  const searchParams = useSearchParams()
  const error = searchParams.get('error')
  const authFailed = error === 'auth_failed' ? 'authFailed' : error === 'other_browser' ? 'authOtherBrowser' : null
  const next = safeNextPath(searchParams.get('next'))

  // Set once the code is sent. Restored from sessionStorage, so a phone
  // reloading this tab after a trip to the mail app lands back on the code
  // screen instead of starting over.
  const [attempt, setAttempt] = useState<LoginAttempt | null>(null)

  // Nobody is signed in here (page.tsx sends them on): unsaved writing left in
  // this browser (Prompt 12) belongs to whoever used it last, so it goes.
  // Sign-out clears it too; this covers signing out without JavaScript and
  // expired sessions.
  useEffect(() => {
    void clearAll()
    void clearQueue()
  }, [])

  useEffect(() => {
    const saved = loadLoginAttempt()
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage only exists in the browser, after hydration
    if (saved) setAttempt(saved)
  }, [])

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-5 px-5 pt-7 pb-8">
      {attempt ? (
        <CodeStep
          attempt={attempt}
          onAttemptChange={setAttempt}
          onChangeEmail={() => setAttempt(null)}
          universityOnly={universityOnly}
        />
      ) : (
        <EmailStep next={next} authFailed={authFailed} onSent={setAttempt} universityOnly={universityOnly} />
      )}
      <p className="mt-4 text-sm leading-6 text-ink">{t('consent')}</p>
      <p className="mt-1 flex flex-wrap gap-x-6 text-sm">
        <Link href={PRIVACY_POLICY_PATH} className="inline-flex min-h-11 items-center text-accent-text underline underline-offset-4">
          {t('privacy')}
        </Link>
        <Link href={TERMS_PATH} className="inline-flex min-h-11 items-center text-accent-text underline underline-offset-4">
          {t('terms')}
        </Link>
      </p>
    </div>
  )
}
