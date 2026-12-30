'use client'

import { useEffect, useRef } from 'react'

// For a button that is replaced by a form or a question, and comes back when
// that closes. The button that had the keyboard's focus is gone from the page
// then, so without this the next Tab starts from the top of the page and a
// screen reader says nothing.
//
// Opening moves the focus to `stepRef` (a title or the form itself, with
// tabIndex={-1}). With `field`, a mouse-and-keyboard computer goes straight to
// the step's first field; a touch screen doesn't, because its keyboard would
// cover the form (as in nudge-dialog.tsx). Closing goes back to `openerRef`,
// unless the focus is already somewhere else (focusHeading below).
export function useStepFocus<Step extends HTMLElement>(open: boolean, { field = false }: { field?: boolean } = {}) {
  const openerRef = useRef<HTMLButtonElement>(null)
  const stepRef = useRef<Step>(null)
  const wasOpen = useRef(false)

  useEffect(() => {
    if (open === wasOpen.current) return
    wasOpen.current = open
    if (open) {
      const step = stepRef.current
      const first =
        field && window.matchMedia('(pointer: fine)').matches
          ? step?.querySelector<HTMLElement>('input:not([type="hidden"]), textarea')
          : null
      ;(first ?? step)?.focus({ preventScroll: true })
      // The whole step clear of the phone's tab bar (scroll-padding in globals.css).
      const group = step?.closest('form, [role="group"]') ?? step
      group?.scrollIntoView({ block: 'nearest' })
    } else if (!document.activeElement || document.activeElement === document.body) {
      openerRef.current?.focus({ preventScroll: true })
    }
  }, [open, field])

  return { openerRef, stepRef }
}

// After an action that takes its own button off the page (a removed row, tasks
// that were handed out): on to a heading that stays, given tabIndex={-1}.
export function focusHeading(id: string) {
  document.getElementById(id)?.focus({ preventScroll: true })
}
