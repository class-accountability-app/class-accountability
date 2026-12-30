'use client'

import { usePathname } from 'next/navigation'
import { showsClassBar } from '@/lib/nav'

// The layout around every page of a class doesn't know which one is open.
export function OnClassPages({ children }: { children: React.ReactNode }) {
  return showsClassBar(usePathname()) ? children : null
}
