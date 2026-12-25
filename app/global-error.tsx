'use client'

import type { CSSProperties } from 'react'
import { primaryButtonClass } from '@/components/buttons'
import { GLOBAL_ERROR_TEXT } from '@/lib/global-error-text'
import './globals.css'

// When the root layout itself fails (app/error.tsx sits inside it, so it can't
// catch that). This page replaces the layout: no header, no next-intl and no
// known language, so it shows Japanese with English underneath, like
// public/offline.html. Nothing about the error itself is shown.
const { ja, en } = GLOBAL_ERROR_TEXT

// The layout loads Outfit; without a value here every font rule that starts
// with it would be dropped.
const fonts = { '--font-outfit': 'system-ui' } as CSSProperties

export default function GlobalError() {
  return (
    <html lang="ja" className="h-full antialiased" style={fonts}>
      <body className="min-h-full font-body">
        <title>{`${ja.title} / ${en.title}`}</title>
        <main className="px-4 pt-12 pb-8 sm:px-6">
          <div role="alert" className="rule-card tint-hudson mx-auto flex w-full max-w-md flex-col gap-3.5 px-5 py-5">
            <h1 className="font-heading text-[28px] leading-tight font-bold text-ink">
              {ja.title}
              <span lang="en" className="mt-1 block text-[18px] font-semibold">
                {en.title}
              </span>
            </h1>
            <p className="text-[15px] leading-7 text-ink">{ja.body}</p>
            <p lang="en" className="text-[15px] leading-7 text-ink">
              {en.body}
            </p>
            <div className="pt-1">
              {/* A full reload, not Next's retry(): there is no page left to
                  keep, and it also helps when a file of an older version of
                  the app is gone. */}
              <button type="button" onClick={() => window.location.reload()} className={primaryButtonClass}>
                {ja.retry} <span lang="en">/ {en.retry}</span>
              </button>
            </div>
          </div>
        </main>
      </body>
    </html>
  )
}
