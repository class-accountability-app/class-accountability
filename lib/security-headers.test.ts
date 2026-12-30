import { describe, expect, it } from 'vitest'
import { contentSecurityPolicy, securityHeaders } from './security-headers'

const env = { supabaseUrl: 'https://abc.supabase.co' }

// One directive's sources, e.g. sourcesOf(policy, 'img-src').
function sourcesOf(policy: string, name: string): string[] {
  const found = policy.split('; ').filter((directive) => directive.split(' ')[0] === name)
  expect(found, name).toHaveLength(1)
  return found[0].split(' ').slice(1)
}

describe('securityHeaders', () => {
  const headers = Object.fromEntries(securityHeaders(env).map(({ key, value }) => [key, value]))

  it('stops other sites from framing the app', () => {
    expect(headers['X-Frame-Options']).toBe('DENY')
    expect(headers['Content-Security-Policy']).toBe("frame-ancestors 'none'")
  })

  it('sends other sites the address but never the path', () => {
    expect(headers['Referrer-Policy']).toBe('strict-origin-when-cross-origin')
  })

  it('leaves copying and sharing alone', () => {
    expect(headers['Permissions-Policy']).not.toMatch(/clipboard|share/)
  })

  it('only reports what the full policy would block', () => {
    expect(headers['Content-Security-Policy-Report-Only']).toBe(contentSecurityPolicy(env))
  })
})

describe('contentSecurityPolicy', () => {
  it('allows Supabase over https and wss, and nothing wider', () => {
    expect(sourcesOf(contentSecurityPolicy(env), 'connect-src')).toEqual([
      "'self'",
      'https://abc.supabase.co',
      'wss://abc.supabase.co',
    ])
  })

  it('uses ws for a local http address', () => {
    expect(sourcesOf(contentSecurityPolicy({ supabaseUrl: 'http://127.0.0.1:54399' }), 'connect-src')).toEqual([
      "'self'",
      'http://127.0.0.1:54399',
      'ws://127.0.0.1:54399',
    ])
  })

  it.each([undefined, '', 'not a url'])('stays valid without a Supabase address (%j)', (supabaseUrl) => {
    expect(sourcesOf(contentSecurityPolicy({ supabaseUrl }), 'connect-src')).toEqual(["'self'"])
  })

  it('allows the bot check only once it is set up', () => {
    expect(contentSecurityPolicy(env)).not.toContain('cloudflare')
    const policy = contentSecurityPolicy({ ...env, botCheck: true })
    expect(sourcesOf(policy, 'script-src')).toContain('https://challenges.cloudflare.com')
    expect(sourcesOf(policy, 'frame-src')).toContain('https://challenges.cloudflare.com')
  })

  it('allows eval only in development', () => {
    expect(contentSecurityPolicy(env)).not.toContain('unsafe-eval')
    expect(sourcesOf(contentSecurityPolicy({ ...env, dev: true }), 'script-src')).toContain("'unsafe-eval'")
  })
})
