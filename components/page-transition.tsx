'use client'

import { useState, useSyncExternalStore } from 'react'

const never = () => () => {}

// Page changes. Used by every template.tsx: a template, unlike a layout,
// remounts when the segment right below it changes, so each new page fades in
// once (.page-enter in globals.css). The old page is gone by then: the two are
// never on the screen together. While the new page loads, the old one stays
// (components/page-skeleton.tsx). A save or a refresh of the same page doesn't
// remount it, so nothing moves then.
//
// Plain CSS and not React's <ViewTransition>: iPhone Safari drew the old page
// at full strength under the new one until the animation was over.
export function PageTransition({ children }: { children: React.ReactNode }) {
  // The first page comes as HTML from the server and is simply there; only
  // pages opened from inside the app fade in.
  const inBrowser = useSyncExternalStore(never, () => true, () => false)
  const [fadesIn] = useState(inBrowser)
  return <div className={`flex min-w-0 flex-1 flex-col ${fadesIn ? 'page-enter' : ''}`}>{children}</div>
}
