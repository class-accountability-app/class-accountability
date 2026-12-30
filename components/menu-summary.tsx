'use client'

import type { ReactNode } from 'react'
import { closeMenu } from '@/lib/dialog'

// The button of a <details class="menu-details">: closing plays the list's
// animation first. Without JavaScript the browser opens and closes it.
export function MenuSummary({ className, children }: { className: string; children: ReactNode }) {
  return (
    <summary
      className={className}
      onClick={(e) => {
        const menu = e.currentTarget.parentElement
        if (!(menu instanceof HTMLDetailsElement) || !menu.open) return
        e.preventDefault()
        closeMenu(menu)
      }}
    >
      {children}
    </summary>
  )
}
