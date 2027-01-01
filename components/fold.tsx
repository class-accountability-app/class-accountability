import type { ReactNode } from 'react'
import { smallButtonClass } from '@/components/buttons'
import { FoldChevron } from '@/components/fold-chevron'
import { SmallArrow } from '@/components/small-arrow'

// Older or finished things under one line at the end of a list:
// 「前のお知らせ（2件）」. Works before the page's JavaScript is there. On the
// board and in its cards (`small`) the line is a small button.
export function Fold({ label, small = false, children }: { label: string; small?: boolean; children: ReactNode }) {
  return (
    <details>
      {small ? (
        <summary className={`${smallButtonClass} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
          <SmallArrow />
          {label}
        </summary>
      ) : (
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-[13px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
          <span className="underline underline-offset-4">{label}</span>
          <FoldChevron />
        </summary>
      )}
      {children}
    </details>
  )
}
