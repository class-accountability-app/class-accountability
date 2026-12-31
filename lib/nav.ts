import type { AccountType } from '@/lib/account-type'

// The app's four destinations, shared by the phone tab bar and the desktop
// header links, plus the path rules both of them (and the proxy) rely on.

export type TabId = 'home' | 'classes' | 'nudges' | 'settings'

export const TAB_IDS: readonly TabId[] = ['home', 'classes', 'nudges', 'settings']

// Pages outside the signed-in app: no tab bar, no welcome redirect.
const OUTSIDE_APP = /^\/(login|auth|welcome)(\/|$)/

export function isOutsideApp(pathname: string): boolean {
  return OUTSIDE_APP.test(pathname)
}

// The class invitation (screen 04) is a single decision with its own buttons,
// so it has no tab bar either. It stays inside the app for the welcome
// redirect: a student who hasn't chosen a name goes through /welcome first.
const JOIN_PAGE = /^\/join(\/|$)/

// The team join page (0028) is the same kind of single decision.
const TEAM_PAGE = /^\/team(\/|$)/

// The first-run steps (Prompt 15) are one question each, also without tabs.
const START_PAGE = /^\/start(\/|$)/

export function hidesTabBar(pathname: string): boolean {
  return isOutsideApp(pathname) || JOIN_PAGE.test(pathname) || TEAM_PAGE.test(pathname) || START_PAGE.test(pathname)
}

// The header ログアウト link on phones: only where there's no tab bar to
// reach 設定 from, once signed in (mockups 03 and 04).
export function showsHeaderSignOutOnPhones(pathname: string): boolean {
  return pathname === '/welcome' || JOIN_PAGE.test(pathname) || TEAM_PAGE.test(pathname) || START_PAGE.test(pathname)
}

// One of my classes, as the navigation needs it: `inTeam` is true when I am
// in an active team there (never for a class I organize, 0015).
export type NavClass = { id: string; inTeam: boolean }

// Where "open this class" leads: the team's board once I'm in a team (that is
// where the work is; the board links back to the class page), otherwise the
// class page, where a team is found or the class is managed.
export function classHref(c: NavClass): string {
  return c.inTeam ? `/classes/${c.id}/project` : `/classes/${c.id}`
}

// The クラス tab opens the class directly when there's exactly one, since
// that's where a student in one class always goes next.
export function classesHref(classes: readonly NavClass[]): string {
  return classes.length === 1 ? classHref(classes[0]) : '/classes'
}

export function tabHref(tab: TabId, classes: readonly NavClass[]): string {
  switch (tab) {
    case 'home':
      return '/'
    case 'classes':
      return classesHref(classes)
    case 'nudges':
      return '/nudges'
    case 'settings':
      return '/settings'
  }
}

// クラス一覧 and the class switcher, above the class page and the team's board.
// The pages inside have their own way back, and two in a row only confuse.
const CLASS_BAR_PAGE = /^\/classes\/[^/]+(\/project)?$/

export function showsClassBar(pathname: string): boolean {
  return CLASS_BAR_PAGE.test(pathname)
}

// Where a student reads that an offline entry couldn't be sent (Home, the
// class page and the board), so it never moves a text they are writing.
export function showsRefusedEntries(pathname: string): boolean {
  return pathname === '/' || showsClassBar(pathname)
}

function isUnder(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`)
}

// Which tab a page belongs to, or null (e.g. the 404 page).
export function activeTab(pathname: string): TabId | null {
  if (pathname === '/') return 'home'
  if (isUnder(pathname, '/classes')) return 'classes'
  if (isUnder(pathname, '/nudges')) return 'nudges'
  if (isUnder(pathname, '/settings')) return 'settings'
  return null
}

// A teacher's account that studies in no class (only one from before 0072
// can). Organizers can't be in a team (0015), so 声かけ never has anything for
// them; their third tab is お知らせ instead (2026-11-13), from the first day on.
export function isTeacherOnly(type: AccountType | null, roles: readonly string[]): boolean {
  return type === 'teacher' && !roles.includes('student')
}
