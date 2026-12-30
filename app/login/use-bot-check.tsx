'use client'

import { useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { askForToken, botCheckKey, loadBotCheck } from '@/lib/bot-check'

// The bot check for one login step (lib/bot-check.ts). `box` goes near the
// button; it stays empty unless Cloudflare asks the person for a tap.
export function useBotCheck() {
  const t = useTranslations('login')
  const locale = useLocale()
  const boxRef = useRef<HTMLDivElement>(null)
  const [asking, setAsking] = useState(false)
  const sitekey = botCheckKey()

  async function getToken(): Promise<string | undefined> {
    if (!sitekey || !boxRef.current) return undefined
    try {
      const turnstile = await loadBotCheck()
      if (!boxRef.current) return undefined
      return await askForToken(turnstile, boxRef.current, { sitekey, language: locale, onAsk: () => setAsking(true) })
    } catch {
      return undefined
    } finally {
      setAsking(false)
    }
  }

  function preload() {
    if (sitekey) loadBotCheck().catch(() => {})
  }

  const box = sitekey ? (
    <div>
      <p role="status" className="text-sm text-ink">
        {asking ? t('botCheck') : ''}
      </p>
      <div ref={boxRef} />
    </div>
  ) : null

  return { getToken, preload, box }
}
