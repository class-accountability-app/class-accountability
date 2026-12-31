import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const requestHeaders = vi.hoisted(() => ({ current: new Headers() }))
vi.mock('next/headers', () => ({ headers: async () => requestHeaders.current }))

import { seeOther } from './see-other'

describe('seeOther', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', '')
    requestHeaders.current = new Headers({ host: 'www.study-pods.org', 'x-forwarded-proto': 'https' })
  })

  it('answers 303 with the whole address, which iPhone Safari needs', async () => {
    const response = await seeOther('/login')
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('https://www.study-pods.org/login')
  })

  it('keeps the query and the place on the page', async () => {
    const response = await seeOther('/settings?download=failed#my-data')
    expect(response.headers.get('location')).toBe('https://www.study-pods.org/settings?download=failed#my-data')
  })
})

// A Location header written by hand is how the short address got in.
describe('redirects in app/', () => {
  const files = readdirSync('app', { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f))
  it.each(files.filter((f) => /route\.ts$/.test(f)))('%s sets no Location header itself', (file) => {
    expect(readFileSync(join('app', file), 'utf8')).not.toMatch(/\blocation['"]?\s*:/i)
  })
})
