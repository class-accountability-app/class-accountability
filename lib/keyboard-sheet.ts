// Where a sheet goes while a phone's on-screen keyboard is open. iPhone Safari
// keeps the page (and so every fixed element) its full height and lays the
// keyboard over it, then scrolls the visible part, which cut off a dialog's
// title. visualViewport says what is really visible; the sheet is put inside
// it. Pure, so it can be tested without a phone.

export type VisibleArea = {
  // Height of the page's layout viewport (documentElement.clientHeight).
  layoutHeight: number
  // window.visualViewport
  height: number
  offsetTop: number
  scale: number
}

// Less than this is the browser's own bars moving, not a keyboard.
const KEYBOARD_MIN = 150
const GAP = 8

// null = no keyboard: the sheet's own styles place it.
export function sheetPlacement(v: VisibleArea): { top: number; maxHeight: number } | null {
  // Zoomed in by pinching: the visible part is small for another reason.
  if (v.scale > 1.01) return null
  if (v.layoutHeight - v.height < KEYBOARD_MIN) return null
  return { top: Math.max(0, Math.round(v.offsetTop)) + GAP, maxHeight: Math.round(v.height) - GAP * 2 }
}
