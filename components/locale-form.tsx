'use client'

import { useEffect, useRef, useState, useTransition, type ComponentProps } from 'react'
import { setLocale } from '@/i18n/actions'
import type { ErrorKey } from '@/lib/errors'
import { trySend } from '@/lib/try-send'
import { FormError } from '@/components/form-errors'

// The language switch, in the header and in 設定. A form, so it works before
// the page's JavaScript is there too; after that a switch that can't be sent
// says so instead of replacing the page. In the header (`floating`) the
// message hangs under the button and goes with the next tap or Tab elsewhere.
export function LocaleForm({ floating = false, children, ...props }: ComponentProps<'form'> & { floating?: boolean }) {
  const [error, setError] = useState<ErrorKey | null>(null)
  const [, startTransition] = useTransition()
  const messageRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!floating || !error) return
    const close = (e: Event) => {
      if (!messageRef.current?.contains(e.target as Node)) setError(null)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('focusin', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('focusin', close)
    }
  }, [floating, error])

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    // In 設定 the pressed button carries the language.
    const pressed = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
    if (pressed?.name) data.set(pressed.name, pressed.value)
    setError(null)
    startTransition(async () => {
      const result = await trySend(setLocale(data).then(() => ({ error: null })))
      if (result.error) setError(result.error)
    })
  }

  return (
    <div className={floating ? 'relative' : 'flex flex-col gap-2.5'}>
      <form {...props} action={setLocale} onSubmit={handleSubmit}>
        {children}
      </form>
      {error && (
        <div
          ref={messageRef}
          className={floating ? 'rule-card absolute top-full right-0 z-30 mt-1 w-72 max-w-[calc(100vw-2rem)] px-4 py-3 shadow-lg' : undefined}
        >
          <FormError error={error} />
        </div>
      )}
    </div>
  )
}
