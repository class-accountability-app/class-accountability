import { describe, expect, it } from 'vitest'
import { isPublicPath, skipsNameCheck } from './public-paths'

describe('isPublicPath', () => {
  it.each(['/', '/privacy', '/terms', '/pricing', '/legal', '/teachers', '/teachers/demo', '/teachers/demo/board', '/teachers/demo/report', '/robots.txt', '/sitemap.xml', '/api/health', '/login', '/auth/confirm', '/auth/callback'])(
    '%s is public',
    (path) => {
      expect(isPublicPath(path)).toBe(true)
    }
  )

  // The browser fetches these in the background, logged out too.
  it.each(['/manifest.webmanifest', '/sw.js', '/offline.html'])('installed-app file %s is public', (path) => {
    expect(isPublicPath(path)).toBe(true)
  })

  it.each([
    '/classes',
    '/classes/abc/progress',
    '/join/K7M3Q9TX',
    '/welcome',
    '/settings',
    '/nudges',
    '/privacy/extra',
    '/privacyx',
    '/terms/extra',
    '/pricing/extra',
    '/teachers/extra',
    '/teachers/demo/extra',
    '/start/teacher',
    '/loginx',
    '/authorize',
    '/sw.js/x',
    '/offline',
    '/api/health/extra',
    '/api/google/connect',
  ])('%s still needs a login', (path) => {
    expect(isPublicPath(path)).toBe(false)
  })
})

describe('skipsNameCheck', () => {
  it('lets the public pages through before a name is chosen', () => {
    expect(skipsNameCheck('/privacy')).toBe(true)
    expect(skipsNameCheck('/terms')).toBe(true)
    expect(skipsNameCheck('/pricing')).toBe(true)
    expect(skipsNameCheck('/legal')).toBe(true)
    expect(skipsNameCheck('/teachers')).toBe(true)
    expect(skipsNameCheck('/teachers/demo')).toBe(true)
    expect(skipsNameCheck('/teachers/demo/board')).toBe(true)
    expect(skipsNameCheck('/teachers/demo/report')).toBe(true)
    expect(skipsNameCheck('/')).toBe(false)
  })
})
