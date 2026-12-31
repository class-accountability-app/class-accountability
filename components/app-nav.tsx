'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import {
  TAB_IDS,
  activeTab,
  hidesTabBar,
  isOutsideApp,
  showsHeaderSignOutOnPhones,
  tabHref,
  type NavClass,
  type TabId,
} from '@/lib/nav'
import { SignOutForm } from '@/components/sign-out-form'

// Line icons from the mockups' tab bar (docs/mockups/phase1, 12 and 13).
function TabIcon({ tab }: { tab: TabId }) {
  return (
    <svg
      aria-hidden
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {tab === 'home' && (
        <>
          <path d="M3 10.5L12 3l9 7.5" />
          <path d="M5.5 9v11h13V9" />
          <path d="M10 20v-6h4v6" />
        </>
      )}
      {tab === 'classes' && (
        <>
          <path d="M4 4.5h7a2 2 0 0 1 2 2V20a1.5 1.5 0 0 0-1.5-1.5H4z" />
          <path d="M20 4.5h-7a2 2 0 0 0-2 2V20a1.5 1.5 0 0 1 1.5-1.5H20z" />
        </>
      )}
      {tab === 'nudges' && (
        <>
          <path d="M4 5h16v11H9l-4 3.5V16H4z" />
          <path d="M8 9.5h8M8 12.5h5" />
        </>
      )}
      {tab === 'settings' && (
        <>
          <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
          <circle cx="16" cy="7" r="2" />
          <circle cx="10" cy="17" r="2" />
        </>
      )}
    </svg>
  )
}

// Where the pill is. It leaves for the tapped tab at once, while the page is
// still on its way (onNavigate: not for a tab opened in a new window), and
// follows the address after that, also for Back or a link in the page.
// `moved` stays false until the first tap, so opening the app doesn't stretch it.
function usePill(current: TabId | null, pathname: string) {
  const [tapped, setTapped] = useState<TabId | null>(null)
  const [moved, setMoved] = useState(false)
  const [seenPath, setSeenPath] = useState(pathname)
  if (seenPath !== pathname) {
    setSeenPath(pathname)
    setTapped(null)
  }
  const shown = tapped ?? current
  return {
    shown,
    moved,
    // On the way to another tab: the old page fades with the pill (globals.css).
    leaving: tapped !== null && tapped !== current,
    go: (tab: TabId) => {
      setTapped(tab)
      if (tab !== shown) setMoved(true)
    },
  }
}

// The other tabs' pages are loaded before they are tapped (kept-pages.tsx), but
// only a moment after the app opens: the page in front comes first, and so do
// the tabs' light loading pages, for a tap on a slow line.
const AHEAD_AFTER_MS = 1000

function useLoadAhead(): boolean {
  const [ahead, setAhead] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setAhead(true), AHEAD_AFTER_MS)
    return () => clearTimeout(timer)
  }, [])
  return ahead
}

// The porcelain pill behind the current tab's icon: one element that slides
// (globals.css, .tab-pill), under the links. It is laid out like a tab, with
// an invisible label, so it sits exactly behind the icon. `tabClass` is the
// tab's own box, `pillClass` the icon's.
function Pill({ shown, moved, tabClass, pillClass }: { shown: TabId | null; moved: boolean; tabClass: string; pillClass: string }) {
  return (
    <div
      aria-hidden
      className={`tab-pill pointer-events-none absolute top-0 left-0 ${tabClass}`}
      style={{ '--tab': shown ? TAB_IDS.indexOf(shown) : 0, opacity: shown ? 1 : 0 } as React.CSSProperties}
    >
      {/* A new key replays the stretch on every move. */}
      <span key={shown} className={`${pillClass} rounded-full bg-page-bg ${moved ? 'tab-pill-stretch' : ''}`} />
      <span className="invisible">&nbsp;</span>
    </div>
  )
}

// The sizes of both menus are in rem, so that they grow as one when someone sets
// larger text in the browser: with a few of them in px, the menu covered the
// page and the pill sat on the wrong tab.

// Phones (under 768px): a floating Umbra bar above the home indicator, the
// current tab on a porcelain pill. The spacer sits in the page flow with the
// bar's height, so the last thing on a page can always scroll clear of it.
export function TabBar({ classes, teacherOnly = false }: { classes: NavClass[]; teacherOnly?: boolean }) {
  const t = useTranslations('nav')
  const pathname = usePathname()
  const current = activeTab(pathname)
  const { shown, moved, leaving, go } = usePill(current, pathname)
  const ahead = useLoadAhead()
  if (hidesTabBar(pathname)) return null

  return (
    <>
      <div aria-hidden className="h-[calc(6rem+env(safe-area-inset-bottom))] shrink-0 md:hidden" />
      <nav
        aria-label={t('main')}
        data-leaving={leaving || undefined}
        className="tab-bar fixed right-[calc(12px+env(safe-area-inset-right))] bottom-[calc(12px+env(safe-area-inset-bottom))] left-[calc(12px+env(safe-area-inset-left))] z-20 rounded-[28px] bg-ink md:hidden"
      >
        <div className="relative mx-1.5">
          <Pill
            shown={shown}
            moved={moved}
            tabClass="tab-pill-x flex h-[4.25rem] w-1/4 flex-col items-center justify-center gap-[3px] text-[0.6875rem]"
            pillClass="h-8 w-14 max-w-full shrink-0"
          />
          <ul className="relative grid h-[4.25rem] grid-cols-4">
            {TAB_IDS.map((tab) => {
              const isCurrent = tab === current
              const onPill = tab === shown
              return (
                <li key={tab} className="flex">
                  <Link
                    href={tabHref(tab, classes)}
                    prefetch={ahead && !isCurrent ? true : null}
                    onNavigate={() => go(tab)}
                    aria-current={isCurrent ? 'page' : undefined}
                    className={`tab-link relative flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-[3px] rounded-[22px] text-[0.6875rem] text-page-bg focus-visible:outline-page-bg ${
                      onPill ? 'font-bold' : 'font-medium'
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`tab-icon flex h-8 w-14 max-w-full items-center justify-center rounded-full ${onPill ? 'on-pill text-ink' : ''}`}
                    >
                      <TabIcon tab={tab} />
                    </span>
                    {t(tab === 'nudges' && teacherOnly ? 'tabs.announcements' : `tabs.${tab}`)}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      </nav>
    </>
  )
}

// 768px and up: the same four destinations as a dark side menu on the left
// (screen A of the 2026-11-06 design). A spacer keeps the page clear of it.
export function SideMenu({ classes, teacherOnly = false }: { classes: NavClass[]; teacherOnly?: boolean }) {
  const t = useTranslations('nav')
  const pathname = usePathname()
  const current = activeTab(pathname)
  const { shown, moved, leaving, go } = usePill(current, pathname)
  const ahead = useLoadAhead()
  if (isOutsideApp(pathname)) return null

  return (
    <div className="print-hidden hidden w-30 shrink-0 md:block">
      <nav
        aria-label={t('main')}
        data-leaving={leaving || undefined}
        className="tab-bar sticky top-4 mt-4 ml-4 w-24 rounded-[28px] bg-ink py-4"
      >
        <div className="relative mx-auto w-20">
          <Pill
            shown={shown}
            moved={moved}
            tabClass="tab-pill-y flex h-16 w-20 flex-col items-center justify-center gap-1 text-xs"
            pillClass="h-9 w-14 shrink-0"
          />
          <ul className="relative flex flex-col items-center gap-2">
            {TAB_IDS.map((tab) => {
              const isCurrent = tab === current
              const onPill = tab === shown
              return (
                <li key={tab}>
                  <Link
                    href={tabHref(tab, classes)}
                    prefetch={ahead && !isCurrent ? true : null}
                    onNavigate={() => go(tab)}
                    aria-current={isCurrent ? 'page' : undefined}
                    className={`tab-link flex h-16 w-20 flex-col items-center justify-center gap-1 rounded-[20px] text-xs text-page-bg focus-visible:outline-page-bg ${
                      onPill ? 'font-bold' : 'font-medium'
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`tab-icon flex h-9 w-14 items-center justify-center rounded-full ${onPill ? 'on-pill text-ink' : ''}`}
                    >
                      <TabIcon tab={tab} />
                    </span>
                    {t(tab === 'nudges' && teacherOnly ? 'tabs.announcements' : `tabs.${tab}`)}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      </nav>
    </div>
  )
}

// Logged-out visitors on the landing page and the privacy policy get the
// design's ログイン button in the header. Not on /login itself.
const SHOWS_HEADER_LOG_IN = new Set(['/', '/privacy', '/teachers', '/teachers/demo', '/teachers/demo/board', '/teachers/demo/report'])

export function HeaderLogIn() {
  const t = useTranslations('nav')
  const pathname = usePathname()
  if (!SHOWS_HEADER_LOG_IN.has(pathname)) return null

  return (
    <Link
      href="/login"
      className="btn ml-1 inline-flex h-11 items-center rounded-full bg-accent px-4 text-[15px] font-semibold text-white sm:px-[22px]"
    >
      {t('logIn')}
    </Link>
  )
}

// On phones, log out lives in 設定 (mockups 12, 13); the welcome screen and
// the class invitation have no tab bar, so they keep the header link
// (mockups 03, 04). Desktop always has it.
export function HeaderSignOut() {
  const t = useTranslations('nav')
  const pathname = usePathname()
  const onPhonesToo = showsHeaderSignOutOnPhones(pathname)

  return (
    <SignOutForm
      className={onPhonesToo ? undefined : 'hidden md:block'}
      buttonClassName="nav-link min-h-11 px-2 font-meta text-xs text-muted"
    >
      {t('signOut')}
    </SignOutForm>
  )
}
