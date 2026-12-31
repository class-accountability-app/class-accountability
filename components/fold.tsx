import type { ReactNode } from 'react'
import { FoldChevron } from '@/components/fold-chevron'

// Older or finished things under one line at the end of a list:
// 「前のお知らせ（2件）」. Works before the page's JavaScript is there.
export function Fold({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-[13px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
        <span className="underline underline-offset-4">{label}</span>
        <FoldChevron />
      </summary>
      {children}
    </details>
  )
}
