import { describe, expect, it } from 'vitest'
import { isPublicPath, skipsNameCheck } from './public-paths'

describe('isPublicPath', () => {
  it.each(['/', '/privacy', '/terms', '/pricing', '/legal', '/robots.txt', '/sitemap.xml', '/login', '/auth/confirm', '/auth/callback'])(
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
    '/loginx',
    '/authorize',
    '/sw.js/x',
    '/offline',
  ])('%s still needs a login', (path) => {
    expect(isPublicPath(path)).toBe(false)
  })
})

describe('skipsNameCheck', () => {
  it('lets /privacy and /terms through before a name is chosen', () => {
    expect(skipsNameCheck('/privacy')).toBe(true)
    expect(skipsNameCheck('/terms')).toBe(true)
    expect(skipsNameCheck('/pricing')).toBe(true)
    expect(skipsNameCheck('/legal')).toBe(true)
    expect(skipsNameCheck('/')).toBe(false)
  })
})
