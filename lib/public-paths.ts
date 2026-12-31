// Which paths a logged-out visitor may open without being sent to /login.
// Everything else (every page inside the app, /join/{code}, /welcome) still
// redirects to /login?next=…, exactly as before.

// Whole sections: the login flow.
const PUBLIC_PREFIXES = ['/login', '/auth']

// Single pages: the landing page (logged in, / is Home: the page decides),
// the privacy policy, the terms, pricing, the 特商法 page and the teacher pages, what crawlers ask for, and the installed-app files
// (the proxy's matcher already skips those; this is the backstop).
const PUBLIC_EXACT = new Set([
  '/',
  '/privacy',
  '/terms',
  '/pricing',
  '/legal',
  '/teachers',
  '/teachers/demo',
  '/teachers/demo/board',
  '/teachers/demo/report',
  '/robots.txt',
  '/sitemap.xml',
  // Asked by the scheduled check, which has no login (.github/workflows/health.yml).
  '/api/health',
  '/manifest.webmanifest',
  '/sw.js',
  '/offline.html',
])

// A student's calendar feed (0062): calendar apps can't log in, so the token in
// the address is the permission, and the database checks it.
const CALENDAR_FEED = /^\/api\/calendar\/[0-9a-f]{64}\.ics$/

export function isPublicPath(pathname: string): boolean {
  if (CALENDAR_FEED.test(pathname)) return true
  if (PUBLIC_EXACT.has(pathname)) return true
  return PUBLIC_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
}

// Pages anyone can read before choosing a display name, so /welcome doesn't
// get in the way (the policy and the terms are linked from the login
// page, the teacher pages from the landing page and the footer).
export function skipsNameCheck(pathname: string): boolean {
  return ['/privacy', '/terms', '/pricing', '/legal', '/teachers', '/teachers/demo', '/teachers/demo/board', '/teachers/demo/report'].includes(pathname)
}
