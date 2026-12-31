'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { secondaryButtonClass } from '@/components/buttons'
import { showsRefusedEntries } from '@/lib/nav'
import { afterSending, markRefused, readQueue, removeQueued, sortQueue, type QueuedLog } from '@/lib/offline-log'
import { logTaskProgress } from '@/app/classes/[classId]/project/actions'

// Sends ＋記録 entries saved while offline (lib/offline-log.ts): when the app
// opens, when the connection comes back, and right after one is queued if the
// browser thinks it is online. Root layout, signed in only. An entry that is
// refused for good or waited too long is shown above the page until the student confirms it.
export function OfflineLogSync({ userId }: { userId: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const t = useTranslations('refusedEntries')
  const running = useRef(false)
  const [refused, setRefused] = useState<QueuedLog[]>([])

  useEffect(() => {
    async function showRefused() {
      setRefused(sortQueue(await readQueue(), userId, Date.now()).refused)
    }

    async function flush() {
      if (running.current || !navigator.onLine) return
      running.current = true
      let changed = 0
      try {
        const { send, expired, drop } = sortQueue(await readQueue(), userId, Date.now())
        for (const entry of drop) await removeQueued(entry.clientId)
        for (const entry of expired) await markRefused(entry, 'tooOld')
        for (const entry of send) {
          let result
          try {
            result = await logTaskProgress(entry.classId, entry.taskId, {
              amount: entry.amount,
              note: entry.note,
              clientId: entry.clientId,
            })
          } catch {
            // Still no connection: keep the rest for the next try.
            break
          }
          // An entry is deleted only once it is saved. A kept one goes out
          // the next time.
          const next = afterSending(result.error)
          if (next === 'stop') break
          if (next === 'keep') continue
          if (next === 'remove') await removeQueued(entry.clientId)
          else await markRefused(entry, next.refused)
          changed++
        }
      } finally {
        running.current = false
      }
      await showRefused()
      // Refused: the page is out of date too (another owner, a finished project).
      if (changed > 0) router.refresh()
    }

    void showRefused()
    void flush()
    window.addEventListener('online', flush)
    window.addEventListener('offline-log-queued', flush)
    return () => {
      window.removeEventListener('online', flush)
      window.removeEventListener('offline-log-queued', flush)
    }
  }, [userId, router])

  if (refused.length === 0 || !showsRefusedEntries(pathname)) return null
  return (
    // Stays on the screen: the student may be far down the board when it comes.
    <div className="print-hidden sticky top-[env(safe-area-inset-top)] z-20 px-4 pt-3 sm:px-6">
      <section
        role="status"
        aria-labelledby="refused-entries"
        className="rule-card tint-hudson mx-auto flex max-h-[60dvh] w-full max-w-md flex-col gap-2 overflow-y-auto px-5 py-5 md:max-w-xl lg:max-w-4xl"
      >
        <h2 id="refused-entries" className="font-heading text-[17px] leading-7 font-bold text-ink">
          {t('title')}
        </h2>
        <p className="text-sm leading-7 text-ink">{t('body')}</p>
        <ul className="flex flex-col gap-2">
          {refused.map((entry) => (
            <li key={entry.clientId} className="text-sm leading-7 text-ink [overflow-wrap:anywhere]">
              <span className="font-semibold">{t('entry', { title: entry.title ?? t('untitled'), amount: entry.amount })}</span>
              {entry.note && <span className="block">{t('memo', { note: entry.note })}</span>}
              <span className="block">{t(`reason.${entry.refused ?? 'invalid'}`)}</span>
            </li>
          ))}
        </ul>
        <div className="pt-1">
          <button
            type="button"
            className={secondaryButtonClass}
            onClick={async () => {
              setRefused([])
              document.getElementById('main')?.focus()
              for (const entry of refused) await removeQueued(entry.clientId)
            }}
          >
            {t('ok')}
          </button>
        </div>
      </section>
    </div>
  )
}
