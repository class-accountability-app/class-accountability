'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { TASK_DONE_EVENT, teamBar, type TaskDoneDetail } from '@/lib/celebrate'

// 目標に届きました (0054). Mounted once in the root layout, so it outlives the
// ＋記録 form, which disappears as soon as its task is done. The form and the
// editor send TASK_DONE_EVENT (celebrateTaskDone in lib/celebrate.ts) when a
// save takes a task to its target, and the board's check when its owner says a
// task is done.
//
// The moment is the brand's own pod filling up: the peas pop in one by one,
// the last one green (you), the pod swells once and a check stamps down, on a
// Farmer's Market card (done / on track). Then the team's bar grows by this
// task, when the event says how many are done. No confetti, no sound, no points
// (docs/brand.md). It says the same in words, through a polite live region,
// and closes itself after a few seconds. Under reduced motion nothing moves.
const SHOW_MS = 6500
// .done-card.is-leaving in globals.css.
const LEAVE_MS = 200

export function DoneCelebration() {
  const t = useTranslations('project.done')
  const [shown, setShown] = useState<(TaskDoneDetail & { more: number; key: number }) | null>(null)
  const [leaving, setLeaving] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // The card goes down first, then it is gone.
  function leave() {
    if (timer.current) clearTimeout(timer.current)
    setLeaving(true)
    timer.current = setTimeout(() => setShown(null), LEAVE_MS)
  }

  useEffect(() => {
    const onDone = (e: Event) => {
      const detail = (e as CustomEvent<TaskDoneDetail>).detail
      if (!detail || typeof detail.title !== 'string') return
      setShown({ ...detail, more: typeof detail.more === 'number' && detail.more > 0 ? detail.more : 0, key: Date.now() })
      setLeaving(false)
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => leave(), SHOW_MS)
    }
    window.addEventListener(TASK_DONE_EVENT, onDone)
    return () => {
      window.removeEventListener(TASK_DONE_EVENT, onDone)
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  const bar = teamBar(shown?.team)

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-4 md:bottom-8"
    >
      {shown && (
        <div
          key={shown.key}
          className={`done-card ${leaving ? 'is-leaving' : ''} rule-card tint-olive pointer-events-auto flex w-full max-w-sm items-center gap-3.5 px-5 py-4 shadow-[0_10px_28px_rgb(31_31_31_/_0.16)]`}
        >
          <svg aria-hidden width="64" height="64" viewBox="0 0 100 100" className="shrink-0">
            <rect x="4" y="4" width="92" height="92" rx="26" fill="var(--tint-hudson)" />
            <g transform="translate(-2.2 6.5) rotate(-25 50 50)">
              <g className="done-pod">
                <path d="M10 50 Q50 20 90 50 Q50 80 10 50 Z" fill="var(--ink)" />
                <path d="M89 49 q7 -2 8 -10" fill="none" stroke="var(--ink)" strokeWidth={4} strokeLinecap="round" />
              </g>
              {[30, 44, 58, 72].map((x, i) => (
                <circle
                  key={x}
                  className="done-pea"
                  style={{ animationDelay: `${140 + i * 120}ms` }}
                  cx={x}
                  cy="50"
                  r="6.2"
                  fill={i === 3 ? 'var(--online)' : 'var(--tint-hudson)'}
                />
              ))}
            </g>
            <g className="done-check" style={{ animationDelay: '760ms' }}>
              <circle cx="78" cy="78" r="17" fill="var(--ink)" stroke="var(--tint-hudson)" strokeWidth="4" />
              <path d="M70 78 l6 6 l11 -12" fill="none" stroke="var(--surface)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
            </g>
          </svg>
          <div className="min-w-0 flex-1">
            <p className="font-heading text-[17px] leading-7 font-bold text-ink">{t(shown.byHand ? 'titleByHand' : 'title')}</p>
            <p className="text-[13px] leading-6 text-ink [overflow-wrap:anywhere]">{shown.more > 0 ? t('bodyMany', { title: shown.title, count: shown.more }) : t(shown.byHand ? 'bodyByHand' : 'body', { title: shown.title })}</p>
            {bar && shown.team && (
              <>
                <div aria-hidden className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface">
                  <div
                    className="done-team bar-fill h-full rounded-full bg-ink"
                    style={{ width: `${bar.to * 100}%`, '--from': bar.from / bar.to } as React.CSSProperties}
                  />
                </div>
                <p className="text-[13px] leading-6 text-ink">
                  {bar.to === 1 ? t('teamAll') : t('team', { done: shown.team.done, total: shown.team.total })}
                </p>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={leave}
            aria-label={t('close')}
            className="-mr-3 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink hover:bg-surface/60"
          >
            <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      )}
    </div>
  )
}
