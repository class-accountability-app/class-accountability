'use client'

import { useId, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { ErrorKey } from '@/lib/errors'
import { FormError } from '@/components/form-errors'
import { primaryButtonClass, secondaryButtonClass } from '@/components/buttons'
import { webcalUrl } from '@/lib/calendar-feed'
import { trySend } from '@/lib/try-send'
import { newCalendarFeed, turnOffCalendarFeed } from './actions'

// Google's own page for 「URL で追加」. It works on a computer only.
const GOOGLE_ADD_BY_URL = 'https://calendar.google.com/calendar/u/0/r/settings/addbyurl'

// 設定's 「カレンダーに予定を表示」 (0062). The URL is shown once, right after it
// is made: only its hash is stored, so nobody (the app included) can show it
// again. Losing it means making a new one.
export function CalendarRow({ on, lastRead }: { on: boolean; lastRead: string | null }) {
  const t = useTranslations('settings.calendar')
  const tCommon = useTranslations('common')
  const router = useRouter()
  const id = useId()
  const [url, setUrl] = useState<string | null>(null)
  const [confirming, setConfirming] = useState<'reset' | 'off' | null>(null)
  const [message, setMessage] = useState<'copied' | 'copyFailed' | 'turnedOff' | null>(null)
  const [error, setError] = useState<ErrorKey | null>(null)
  const [isPending, startTransition] = useTransition()

  const make = () =>
    startTransition(async () => {
      setError(null)
      setMessage(null)
      const result = await trySend(newCalendarFeed())
      if (result.error !== null) {
        setError(result.error)
        return
      }
      setUrl(result.url)
      setConfirming(null)
      router.refresh()
    })

  const turnOff = () =>
    startTransition(async () => {
      setError(null)
      setMessage(null)
      const result = await trySend(turnOffCalendarFeed())
      if (result.error !== null) {
        setError(result.error)
        return
      }
      setUrl(null)
      setConfirming(null)
      setMessage('turnedOff')
      router.refresh()
    })

  async function copy(text: string) {
    setMessage(null)
    let done: 'copied' | 'copyFailed' = 'copied'
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      done = 'copyFailed'
    }
    requestAnimationFrame(() => setMessage(done))
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm leading-7 text-ink">{t('intro')}</p>
      <p className="text-[13px] leading-[1.7] text-muted">{t('privacy')}</p>

      {url && (
        <div className="flex flex-col gap-3 border-t border-border pt-3">
          <label htmlFor={`${id}-url`} className="text-[15px] font-semibold text-ink">
            {t('urlLabel')}
          </label>
          <input
            id={`${id}-url`}
            type="text"
            readOnly
            value={url}
            onFocus={(e) => e.target.select()}
            aria-describedby={`${id}-once`}
            className="h-12 w-full min-w-0 rounded-lg border border-outline bg-surface px-3 text-base text-ink"
          />
          <p id={`${id}-once`} className="text-[13px] leading-[1.7] text-muted">
            {t('once')}
          </p>
          <button type="button" className={`${primaryButtonClass} self-start`} onClick={() => copy(url)}>
            {t('copy')}
          </button>
          {/* Next to the button: the end of the card is off a phone's screen. */}
          <p role="status" className="text-[13px] leading-[1.7] text-muted empty:hidden">
            {message === 'copied' || message === 'copyFailed' ? t(message) : null}
          </p>

          <h3 className="mt-1 text-[15px] font-semibold text-ink">{t('googleHeading')}</h3>
          <ol className="list-decimal pl-5 text-sm leading-7 text-ink">
            <li>
              {t.rich('google1', {
                link: (chunks) => (
                  <a
                    href={GOOGLE_ADD_BY_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-accent-text underline underline-offset-4"
                  >
                    {chunks}
                  </a>
                ),
              })}
            </li>
            <li>{t('google2')}</li>
          </ol>
          <p className="text-[13px] leading-[1.7] text-muted">{t('googleNote')}</p>

          <h3 className="mt-1 text-[15px] font-semibold text-ink">{t('appleHeading')}</h3>
          <p className="text-sm leading-7 text-ink">{t('appleBody')}</p>
          <a href={webcalUrl(url)} className={`${secondaryButtonClass} self-start`}>
            {t('appleOpen')}
          </a>
        </div>
      )}

      {!on && !url && (
        <button type="button" disabled={isPending} className={`${secondaryButtonClass} self-start`} onClick={make}>
          {isPending ? tCommon('working') : t('make')}
        </button>
      )}

      {(on || url) && !confirming && (
        <div className="flex flex-col gap-3 border-t border-border pt-3">
          {!url && (
            <p className="text-sm leading-7 text-ink">
              {t('on')} {lastRead ? t('lastRead', { when: lastRead }) : t('neverRead')}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {!url && (
              <button type="button" className={secondaryButtonClass} onClick={() => setConfirming('reset')}>
                {t('reset')}
              </button>
            )}
            <button type="button" className={secondaryButtonClass} onClick={() => setConfirming('off')}>
              {t('off')}
            </button>
          </div>
        </div>
      )}

      {confirming && (
        <div className="flex flex-col gap-3 border-t border-border pt-3">
          <p className="text-sm leading-7 text-ink">{t(confirming === 'reset' ? 'resetConfirm' : 'offConfirm')}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isPending}
              className={primaryButtonClass}
              onClick={confirming === 'reset' ? make : turnOff}
            >
              {isPending ? tCommon('working') : t(confirming === 'reset' ? 'reset' : 'off')}
            </button>
            <button type="button" disabled={isPending} className={secondaryButtonClass} onClick={() => setConfirming(null)}>
              {t('cancel')}
            </button>
          </div>
        </div>
      )}

      <FormError error={error} />
      <p role="status" className="text-[13px] leading-[1.7] text-muted empty:hidden">
        {message === 'turnedOff' ? t(message) : null}
      </p>
    </div>
  )
}
