'use client'

import { useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { createKeptPages } from '@/lib/kept-pages'
import { isTyping, noteTyping, refreshIfReachable } from '@/lib/quiet-refresh'

const kept = createKeptPages()

// Mounted once in the root layout. A tab opens at once with the page the
// browser kept; if that may be old, this loads it again behind it, so what a
// teammate changed since then appears a moment later. The same when someone
// comes back to the app, which also gets the other tabs ready again.
export function KeptPages() {
  const path = usePathname()
  const router = useRouter()
  useEffect(() => {
    const check = () => {
      // Without a connection the kept page is better than none.
      if (document.visibilityState !== 'visible' || !navigator.onLine || isTyping(document.activeElement)) return
      if (kept.opened(path, Date.now())) void refreshIfReachable(() => router.refresh())
    }
    check()
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [path, router])
  useEffect(() => {
    document.addEventListener('input', noteTyping)
    return () => document.removeEventListener('input', noteTyping)
  }, [])
  return null
}
