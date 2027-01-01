'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { createClient } from '@/lib/supabase/client'
import { loginErrorKeyFor, type ErrorKey } from '@/lib/errors'
import { secondsUntilResend } from '@/lib/auth/login-code'
import { ASK_TO_LOG_IN, LOGGED_IN_AGAIN, markLoginEnded } from '@/lib/login-ended'
import { sendLoginCode } from '@/app/login/send-code'
import { useBotCheck } from '@/app/login/use-bot-check'
import { useLoginCode } from '@/app/login/use-login-code'
import { ChoiceDialog } from '@/components/choice-dialog'
import { FormError } from '@/components/form-errors'
import { primaryButtonClass, secondaryButtonClass } from '@/components/buttons'

// もう一度ログイン: the login in a pop-up on top of a page whose login has
// ended (lib/login-ended.ts), so the page and everything typed on it stay.
// /login itself can't do that: it clears what is kept on this device, for the
// next person at a shared computer. Mounted once in the root layout; the
// button in an error (components/error-text.tsx) opens it.
//
// The page belongs to one account, so the code goes to that account's own
// address and nobody is asked for one.
export function LoginAgain({ userId, email }: { userId: string; email: string }) {
  const t = useTranslations('loginAgain')
  const tLogin = useTranslations('login')
  const tCommon = useTranslations('common')
  const path = usePathname()
  const [open, setOpen] = useState(false)
  const [sentAt, setSentAt] = useState<number | null>(null)
  const [now, setNow] = useState(0)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<ErrorKey | null>(null)
  const loggedIn = useRef(false)
  const botCheck = useBotCheck()
  const { field, codeRef, verifying, reset, submit } = useLoginCode(email, arrived)
  const secondsLeft = sentAt === null ? 0 : secondsUntilResend(sentAt, now)

  function arrived(id: string | undefined) {
    // The address has a new account since: this page isn't theirs.
    if (id !== userId) {
      window.location.replace('/')
      return
    }
    loggedIn.current = true
    markLoginEnded(false)
    setOpen(false)
  }

  useEffect(() => {
    const ask = () => setOpen(true)
    window.addEventListener(ASK_TO_LOG_IN, ask)
    return () => window.removeEventListener(ASK_TO_LOG_IN, ask)
  }, [])

  // Back from the mail app: the email's button may have logged in already.
  useEffect(() => {
    if (!open) return
    const look = async () => {
      if (document.visibilityState !== 'visible') return
      const { data } = await createClient().auth.getUser()
      if (data.user) arrived(data.user.id)
    }
    document.addEventListener('visibilitychange', look)
    return () => document.removeEventListener('visibilitychange', look)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- arrived only sets state and a ref
  }, [open, userId])

  useEffect(() => {
    if (!open || secondsLeft === 0) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [open, secondsLeft])

  // The code field takes the place of the button that asked for a code.
  useEffect(() => {
    if (sentAt !== null) codeRef.current?.focus()
  }, [sentAt, codeRef])

  async function send() {
    if (sending) return
    setSending(true)
    setSendError(null)
    const { error } = await sendLoginCode(email, path, await botCheck.getToken(), { onlyExisting: true })
    setSending(false)
    if (error) {
      setSendError(loginErrorKeyFor(error, email, false))
      return
    }
    reset()
    setSentAt(Date.now())
    setNow(Date.now())
  }

  // Only once the pop-up has closed: until then the page behind it can't take
  // the focus.
  function closed() {
    if (!loggedIn.current) return
    loggedIn.current = false
    setSentAt(null)
    reset()
    window.dispatchEvent(new Event(LOGGED_IN_AGAIN))
  }

  const address = { email, strong: (chunks: React.ReactNode) => <strong className="break-all text-ink">{chunks}</strong> }
  return (
    <ChoiceDialog open={open} labelledBy="login-again-title" onCancel={() => setOpen(false)} onClosed={closed}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          if (sentAt === null) void send()
          else submit()
        }}
        className="flex flex-col gap-3.5"
      >
        <h2 id="login-again-title" className="font-heading text-[17px] leading-7 font-bold">
          {t('title')}
        </h2>
        <p className="text-[15px] leading-7">{sentAt === null ? t.rich('body', address) : t.rich('sent', address)}</p>
        {sentAt !== null && field}
        {botCheck.box}
        <FormError error={sendError} />
        <div className="flex flex-col gap-2.5 pt-1">
          {sentAt === null ? (
            <button type="submit" autoFocus aria-busy={sending || undefined} className={primaryButtonClass}>
              {sending ? tCommon('sending') : tLogin('submit')}
            </button>
          ) : (
            <button type="submit" aria-busy={verifying || undefined} className={primaryButtonClass}>
              {verifying ? tLogin('verifying') : tLogin('verify')}
            </button>
          )}
          <button type="button" onClick={() => setOpen(false)} className={secondaryButtonClass}>
            {t('later')}
          </button>
        </div>
        {sentAt !== null &&
          (secondsLeft > 0 ? (
            <p className="font-meta text-xs text-muted">{tLogin('resendIn', { seconds: secondsLeft })}</p>
          ) : (
            <button
              type="button"
              onClick={() => void send()}
              aria-busy={sending || undefined}
              className="min-h-11 self-start text-sm text-accent-text underline underline-offset-4"
            >
              {sending ? tCommon('sending') : tLogin('resend')}
            </button>
          ))}
      </form>
    </ChoiceDialog>
  )
}
