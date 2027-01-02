'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { primaryButtonClass, secondaryButtonClass } from '@/components/buttons'
import { FieldError, FormError, describedField } from '@/components/form-errors'
import { loginErrorKeyFor, type ErrorKey } from '@/lib/errors'
import { suggestEmail, typedEmail } from '@/lib/auth/email-typo'
import { saveLoginAttempt, type LoginAttempt } from '@/lib/auth/login-code'
import { sendLoginCode } from './send-code'
import { useBotCheck } from './use-bot-check'

// Screen 01: ask for the email address and send the code.
export function EmailStep({
  next,
  authFailed,
  onSent,
  universityOnly,
}: {
  next: string
  authFailed: 'authFailed' | 'authOtherBrowser' | null
  onSent: (attempt: LoginAttempt) => void
  universityOnly: boolean
}) {
  const t = useTranslations('login')
  const tCommon = useTranslations('common')

  const botCheck = useBotCheck()
  const emailRef = useRef<HTMLInputElement>(null)
  const [email, setEmail] = useState('')
  const [error, setError] = useState<ErrorKey | null>(null)
  const [isPending, startTransition] = useTransition()
  // "Did you mean …@gmail.com?", asked before anything is sent.
  const [suggestion, setSuggestion] = useState<string | null>(null)
  const questionRef = useRef<HTMLParagraphElement>(null)
  // The address the student said is right, so a retry doesn't ask again.
  const keptRef = useRef('')

  useEffect(() => {
    if (error) emailRef.current?.focus()
  }, [error])

  // To the question, not to its first button: a second Enter or tap meant for
  // the send button must not answer it.
  useEffect(() => {
    if (suggestion) questionRef.current?.focus()
  }, [suggestion])

  // No domain check here: the signup trigger enforces the domain while the
  // university-only switch is on (0056), and
  // loginErrorKeyFor turns its failure into the friendly message. Checking
  // first would lock out any older account on another domain.
  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (isPending) return
    setError(null)
    const address = typedEmail(email)
    setEmail(address)
    if (!address) {
      setError('emailInvalid')
      return
    }

    const meant = address === keptRef.current ? null : suggestEmail(address)
    if (meant) {
      setSuggestion(meant)
      // Enter in the field while the question is already open.
      questionRef.current?.focus()
      return
    }
    send(address)
  }

  function answer(address: string) {
    keptRef.current = address
    setEmail(address)
    setSuggestion(null)
    send(address)
  }

  function send(address: string) {
    startTransition(async () => {
      const { error } = await sendLoginCode(address, next, await botCheck.getToken())
      if (error) {
        setError(loginErrorKeyFor(error, address, universityOnly))
        return
      }
      const attempt = { email: address, sentAt: Date.now(), next }
      saveLoginAttempt(attempt)
      onSent(attempt)
    })
  }

  return (
    <>
      <p className="font-meta text-sm text-muted">{t('eyebrow')}</p>
      <h1 className="font-heading text-[28px] leading-tight font-bold text-ink lg:text-[36px]">{t('title')}</h1>
      <p className="text-[15px] text-ink/85">{t('intro')}</p>

      {authFailed && <FormError error={authFailed} />}

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
        <div className="mt-2 flex flex-col gap-2">
          <label htmlFor="login-email" className="text-sm font-semibold text-ink">
            {t('emailLabel')}
          </label>
          <input
            ref={emailRef}
            id="login-email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={email}
            onChange={(e) => {
              setEmail(e.target.value)
              setSuggestion(null)
            }}
            onFocus={botCheck.preload}
            placeholder={t('emailPlaceholder')}
            {...describedField(error, 'login-email-error', 'login-email-hint')}
            className="h-12 w-full rounded-lg border border-outline bg-surface px-3.5 text-ink"
          />
          <FieldError id="login-email-error" error={error} />
          <p id="login-email-hint" className="text-[13px] text-muted">
            {t(universityOnly ? 'emailHint' : 'emailHintAny')}
          </p>
          {botCheck.box}
        </div>
        {suggestion ? (
          <div role="group" aria-labelledby="login-typo-question" className="rule-card tint-hudson flex flex-col gap-3 px-5 py-5">
            <p id="login-typo-question" ref={questionRef} tabIndex={-1} className="text-base text-ink outline-none">
              {t.rich('typoQuestion', {
                email: suggestion,
                strong: (chunks) => <strong className="break-all">{chunks}</strong>,
              })}
            </p>
            <p className="text-sm text-ink">{t('typoBody')}</p>
            <button type="button" onClick={() => answer(suggestion)} className={primaryButtonClass}>
              {t('typoFix')}
            </button>
            <button type="button" onClick={() => answer(email)} className={secondaryButtonClass}>
              {t('typoKeep')}
            </button>
          </div>
        ) : (
          <button
            type="submit"
            aria-busy={isPending || undefined}
            className="btn mt-2 flex h-13 w-full items-center justify-center rounded-full bg-accent text-base font-semibold text-white"
          >
            {isPending ? tCommon('sending') : t('submit')}
          </button>
        )}
      </form>
    </>
  )
}
