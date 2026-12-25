'use client'

import { useEffect, useState } from 'react'
import { sheetPlacement } from '@/lib/keyboard-sheet'

// Follows the on-screen keyboard once a sheet is in
// use (lib/keyboard-sheet.ts).
export function useKeyboardPlacement(active: boolean) {
  const [place, setPlace] = useState<{ top: number; maxHeight: number } | null>(null)
  useEffect(() => {
    const view = window.visualViewport
    if (!active || !view) return
    const update = () => {
      const next = sheetPlacement({
        layoutHeight: document.documentElement.clientHeight,
        height: view.height,
        offsetTop: view.offsetTop,
        scale: view.scale,
      })
      setPlace((cur) => (cur?.top === next?.top && cur?.maxHeight === next?.maxHeight ? cur : next))
    }
    view.addEventListener('resize', update)
    view.addEventListener('scroll', update)
    return () => {
      view.removeEventListener('resize', update)
      view.removeEventListener('scroll', update)
      setPlace(null)
    }
  }, [active])
  return place
}
