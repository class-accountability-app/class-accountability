'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { useStandalone } from '@/components/pwa'
import { FormError } from '@/components/form-errors'
import { loginErrorKeyFor, type ErrorKey } from '@/lib/errors'
import { clearLoginAttempt, saveLoginAttempt, secondsUntilResend, type LoginAttempt } from '@/lib/auth/login-code'
import { OUTLOOK_INBOX_URL, gmailInboxUrl } from '@/lib/auth/mail-links'
import { sendLoginCode } from './send-code'
import { useBotCheck } from './use-bot-check'
import { useLoginCode } from './use-login-code'

// Screen 02: enter the 6-digit code from the email, in the tab that asked for it.
export function CodeStep({
  attempt,
  onAttemptChange,
  onChangeEmail,
  universityOnly,
}: {
  attempt: LoginAttempt
  onAttemptChange: (attempt: LoginAttempt) => void
  onChangeEmail: () => void
  universityOnly: boolean
}) {
  const t = useTranslations('login')
  const tCommon = useTranslations('common')
  const standalone = useStandalone()

  const botCheck = useBotCheck()
  const { field, codeRef, verifying, reset, submit } = useLoginCode(attempt.email, () => {
    clearLoginAttempt()
    // A full page load, so the server renders the signed-in nav.
    window.location.replace(attempt.next)
  })

  const [now, setNow] = useState(() => Date.now())
  const secondsLeft = secondsUntilResend(attempt.sentAt, now)
  const [resending, setResending] = useState(false)
  const [resendError, setResendError] = useState<ErrorKey | null>(null)
  const [resent, setResent] = useState(false)

  useEffect(() => {
    codeRef.current?.focus()
  }, [codeRef])

  // Tick once a second while the resend countdown runs.
  useEffect(() => {
    if (secondsLeft === 0) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [secondsLeft])

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    submit()
  }

  async function handleResend() {
    if (resending) return
    setResending(true)
    setResendError(null)
    setResent(false)
    const { error } = await sendLoginCode(attempt.email, attempt.next, await botCheck.getToken())
    setResending(false)
    if (error) {
      setResendError(loginErrorKeyFor(error, attempt.email, universityOnly))
      return
    }
    const updated = { ...attempt, sentAt: Date.now() }
    saveLoginAttempt(updated)
    onAttemptChange(updated)
    setNow(updated.sentAt)
    setResent(true)
    reset()
    codeRef.current?.focus()
  }

  return (
    <>
      <p className="font-meta text-sm text-muted">{t('eyebrow')}</p>
      <h1 className="font-heading text-[28px] leading-tight font-bold text-ink lg:text-[36px]">{t('codeTitle')}</h1>
      <p className="text-[15px] text-ink/85">
        {t.rich('codeBody', {
          email: attempt.email,
          strong: (chunks) => <strong className="break-all text-ink">{chunks}</strong>,
        })}
      </p>
      {/* The installed app has its own cookies: the email's button logs in
          Safari, not the app. Only the code works here. */}
      {standalone && (
        <p className="rounded-lg border border-accent-text bg-surface px-3.5 py-2.5 text-sm text-ink">
          {t('appUseCode')}
        </p>
      )}

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
        <div className="mt-2">{field}</div>
        <button
          type="submit"
          aria-busy={verifying || undefined}
          className="btn flex h-13 w-full items-center justify-center rounded-full bg-accent text-base font-semibold text-white"
        >
          {verifying ? t('verifying') : t('verify')}
        </button>
      </form>

      {/* Side by side; each wraps onto its own line when narrower than 9rem. */}
      <div className="flex flex-wrap gap-3">
        {[
          { href: gmailInboxUrl(attempt.email), label: t('openInGmail') },
          { href: OUTLOOK_INBOX_URL, label: t('openInOutlook') },
        ].map(({ href, label }) => (
          <a
            key={label}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-12 flex-1 basis-36 items-center justify-center rounded-lg border border-border bg-surface px-3 text-center text-[15px] font-semibold text-ink no-underline"
          >
            {label}
            <span className="sr-only">{t('opensInNewTab')}</span>
          </a>
        ))}
      </div>

      <section
        aria-labelledby="login-help-title"
        className="flex flex-col gap-1.5 rounded-lg border border-border bg-surface px-4 py-3.5"
      >
        <h2 id="login-help-title" className="text-sm font-semibold text-ink">
          {t('helpTitle')}
        </h2>
        <ul className="list-disc pl-[1.2em] text-[13px] text-ink/85">
          <li>{t('helpSpam')}</li>
          <li>{t('helpTypo')}</li>
        </ul>
        {secondsLeft > 0 ? (
          <p className="mt-1 font-meta text-xs text-muted">{t('resendIn', { seconds: secondsLeft })}</p>
        ) : (
          <button
            type="button"
            onClick={handleResend}
            aria-busy={resending || undefined}
            className="mt-1 min-h-11 self-start text-sm text-accent-text underline underline-offset-4"
          >
            {resending ? tCommon('sending') : t('resend')}
          </button>
        )}
        {botCheck.box}
        <FormError error={resendError} />
        {/* Rendered empty first, so screen readers announce the text when it appears. */}
        <p role="status" className="text-sm text-ink">
          {resent ? t('resent') : ''}
        </p>
        <button
          type="button"
          onClick={() => {
            clearLoginAttempt()
            onChangeEmail()
          }}
          className="min-h-11 self-start text-sm text-accent-text underline underline-offset-4"
        >
          {t('changeEmail')}
        </button>
      </section>
    </>
  )
}
