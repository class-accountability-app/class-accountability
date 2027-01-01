'use client'

import { useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { createClient } from '@/lib/supabase/client'
import { FieldError, describedField } from '@/components/form-errors'
import { codeErrorKeyFor, type ErrorKey } from '@/lib/errors'
import { CODE_LENGTH, codeInText, isCompleteCode, normalizeCode } from '@/lib/auth/login-code'

// Typing the 6-digit code from the email: on the login screen (code-step.tsx)
// and in the pop-up of a page whose login has ended (components/login-again.tsx).
// The last digit sends it. `onLoggedIn` gets the account's id; the button
// keeps saying ログイン中… until the caller has moved on.
export function useLoginCode(email: string, onLoggedIn: (userId: string | undefined) => void) {
  const t = useTranslations('login')
  const codeRef = useRef<HTMLInputElement>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<ErrorKey | null>(null)
  const [verifying, setVerifying] = useState(false)
  // A ref as well as state: two quick submits (auto-verify plus a tap on the
  // button) happen before a re-render, so state alone can't stop the second.
  const verifyingRef = useRef(false)
  // The last code verified automatically, so a wrong code isn't retried on
  // every re-render; typing a different code verifies again.
  const autoTriedRef = useRef('')

  async function verify(token: string) {
    if (verifyingRef.current) return
    if (!isCompleteCode(token)) {
      setError('codeFormat')
      codeRef.current?.focus()
      return
    }

    verifyingRef.current = true
    setVerifying(true)
    setError(null)
    // In the browser, like signInWithOtp: Supabase's per-IP limit on
    // verifications then applies to each student, not to the whole class.
    const { data, error } = await createClient().auth.verifyOtp({ email, token, type: 'email' })
    if (error) {
      verifyingRef.current = false
      setVerifying(false)
      setError(codeErrorKeyFor(error))
      codeRef.current?.focus()
      codeRef.current?.select()
      return
    }
    onLoggedIn(data.user?.id)
  }

  function enterCode(text: string) {
    // The code out of a pasted sentence, or whatever digits are typed so far.
    const digits = codeInText(text) ?? normalizeCode(text)
    setCode(digits)
    if (error) setError(null)
    if (isCompleteCode(digits) && digits !== autoTriedRef.current) {
      autoTriedRef.current = digits
      void verify(digits)
    }
  }

  // A new code is on its way: start with an empty field.
  function reset() {
    verifyingRef.current = false
    setVerifying(false)
    setCode('')
    setError(null)
    autoTriedRef.current = ''
  }

  const field = (
    <div className="flex flex-col gap-2">
      <label htmlFor="login-code" className="text-sm font-semibold text-ink">
        {t('codeLabel')}
      </label>
      {/* "one-time-code" is what makes a phone offer the code above its
          keyboard; the email's subject carries it for that
          (docs/auth-email/README.md, section 2).
          No maxLength: it would cut a pasted "123 456" before the
          spaces are stripped. normalizeCode keeps it to 6 digits.
          The 28px size is set on a wrapper: globals.css gives every input
          font-size max(16px, 1em), which beats a text-* class on the
          input itself. */}
      <div className="text-[28px]">
        <input
          ref={codeRef}
          id="login-code"
          name="code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern={`[0-9]{${CODE_LENGTH}}`}
          required
          readOnly={verifying}
          value={code}
          onChange={(e) => enterCode(e.target.value)}
          {...describedField(error, 'login-code-error')}
          className="h-15 w-full rounded-lg border border-outline bg-surface px-3.5 text-center font-meta tracking-[0.5em] text-ink"
        />
      </div>
      <FieldError id="login-code-error" error={error} />
    </div>
  )

  return { field, codeRef, verifying, reset, submit: () => void verify(code) }
}
