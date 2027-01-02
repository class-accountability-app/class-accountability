'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { ErrorKey } from '@/lib/errors'
import { ASK_TO_LOG_IN, LOGGED_IN_AGAIN, markLoginEnded } from '@/lib/login-ended'

const inlineButtonClass =
  'inline-flex min-h-11 items-center text-sm font-semibold text-ink underline underline-offset-4'

// What went wrong, and at the end of the sentence the one thing that helps,
// where there is one. `reveal`: under a button that was just pressed, where a
// phone's tab bar can be over it. Not while someone is writing: the page would
// jump.
export function ErrorText({ error, reveal = false }: { error: ErrorKey; reveal?: boolean }) {
  const t = useTranslations('errors')
  if (error === 'signedOut') return <LoginEnded reveal={reveal} />
  return (
    <>
      {t(error)}
      {(error === 'newVersion' || error === 'documentNewVersion') && (
        <>
          {' '}
          <ReloadButton />
        </>
      )}
      {error === 'projectJustStarted' && (
        <>
          {' '}
          <SeeProjectButton />
        </>
      )}
    </>
  )
}

// 読み込み直す: after 「Study Pods が新しくなった」 (lib/try-send.ts).
export function ReloadButton() {
  const t = useTranslations('common')
  return (
    <button type="button" onClick={() => window.location.reload()} className={inlineButtonClass}>
      {t('reloadPage')}
    </button>
  )
}

// プロジェクトを見る: a teammate was a moment faster (0078). The board of the
// class this page belongs to, loaded anew: it may be the page we are on.
function SeeProjectButton() {
  const t = useTranslations('common')
  const board = usePathname().match(/^\/classes\/[^/]+\/project/)?.[0]
  if (!board) return null
  return (
    <button type="button" onClick={() => window.location.assign(board)} className={inlineButtonClass}>
      {t('seeProject')}
    </button>
  )
}

// ログインする: opens the login on top of this page (components/login-again.tsx).
// Once logged in, the same place says to try again.
function LoginEnded({ reveal }: { reveal: boolean }) {
  const t = useTranslations('errors')
  const tLogin = useTranslations('loginAgain')
  const [again, setAgain] = useState(false)
  const asked = useRef(false)
  const openRef = useRef<HTMLButtonElement>(null)
  const doneRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    markLoginEnded(true)
    const done = () => setAgain(true)
    window.addEventListener(LOGGED_IN_AGAIN, done)
    return () => window.removeEventListener(LOGGED_IN_AGAIN, done)
  }, [])

  useEffect(() => {
    if (reveal) openRef.current?.scrollIntoView({ block: 'nearest' })
  }, [reveal])

  // The button that opened the pop-up is gone: keep the keyboard's place.
  useEffect(() => {
    if (again && asked.current) doneRef.current?.focus({ preventScroll: true })
  }, [again])

  if (again) {
    return (
      <span ref={doneRef} tabIndex={-1} className="text-ink outline-none">
        {t('loggedInAgain')}
      </span>
    )
  }
  return (
    <>
      {t('signedOut')}{' '}
      <button
        ref={openRef}
        type="button"
        onClick={() => {
          asked.current = true
          window.dispatchEvent(new Event(ASK_TO_LOG_IN))
        }}
        className={inlineButtonClass}
      >
        {tLogin('open')}
      </button>
    </>
  )
}
