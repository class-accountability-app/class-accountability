import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { hearDatabase, hearLogin, NoAnswer, patientFetch } from './no-answer'

const URL_ = 'http://db.test'
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

// A client whose every request gets the same answer.
function client(answer: () => Response | Promise<Response>) {
  return createClient(URL_, 'anon', { global: { fetch: async () => answer() }, db: { retry: false }, auth: { persistSession: false } })
}

describe('a page that reads the database', () => {
  const read = (answer: () => Response | Promise<Response>) => hearDatabase(client(answer)).from('classes').select('id').eq('id', 'x').maybeSingle()

  it('gets what is there, and nothing when there is nothing', async () => {
    expect((await read(() => json(200, [{ id: 'x' }]))).data).toEqual({ id: 'x' })
    expect((await read(() => json(200, []))).data).toBeNull()
  })

  it.each([500, 503, 504, 429])('throws on %i', async (status) => {
    await expect(Promise.resolve(read(() => json(status, { code: '57014', message: 'x' })))).rejects.toThrow(NoAnswer)
  })

  it('throws without a connection', async () => {
    await expect(Promise.resolve(read(() => Promise.reject(new TypeError('fetch failed'))))).rejects.toThrow('no answer from classes (status none)')
  })

  it('takes a refusal and a missing function for an answer', async () => {
    expect((await read(() => json(403, { code: '42501', message: 'no' }))).error?.code).toBe('42501')
    const { data, error } = await hearDatabase(client(() => json(404, { code: 'PGRST202', message: 'no' }))).rpc('not_there_yet')
    expect([data, error?.code]).toEqual([null, 'PGRST202'])
  })

  it('throws for a function too, also inside Promise.all and after .then', async () => {
    const down = hearDatabase(client(() => json(503, {})))
    await expect(Promise.all([down.rpc('class_roster', { p_class: 'x' })])).rejects.toThrow('class_roster')
    await expect(Promise.resolve(down.from('projects').select('id').then(({ data }) => data ?? []))).rejects.toThrow('projects')
  })
})

describe('the login', () => {
  const ask = (answer: () => Response | Promise<Response>) => hearLogin(client(answer)).auth.getUser('token')

  it('is known when Supabase says who it is, or that it is over', async () => {
    expect((await ask(() => json(200, { id: 'u' }))).data.user?.id).toBe('u')
    expect((await ask(() => json(403, { code: 'bad_jwt', message: 'x' }))).data.user).toBeNull()
    expect((await hearLogin(client(() => json(200, {}))).auth.getUser()).data.user).toBeNull()
  })

  it.each([429, 500, 502, 503, 504])('is not known on %i', async (status) => {
    await expect(ask(() => json(status, { message: 'x' }))).rejects.toThrow(NoAnswer)
  })

  it('is not known without a connection, or when something else answers', async () => {
    await expect(ask(() => Promise.reject(new TypeError('fetch failed')))).rejects.toThrow(NoAnswer)
    await expect(ask(() => new Response('<html>blocked', { status: 403 }))).rejects.toThrow(NoAnswer)
  })
})

describe('too many questions at once', () => {
  afterEach(() => vi.unstubAllGlobals())
  it.each([
    ['/auth/v1/user', 503],
    ['/auth/v1/token?grant_type=refresh_token', 503],
    // These say on the page that there were too many.
    ['/auth/v1/verify', 429],
    ['/auth/v1/token?grant_type=pkce', 429],
    ['/rest/v1/classes', 429],
  ])('%s becomes %i', async (path, status) => {
    vi.stubGlobal('fetch', async () => json(429, { code: 'over_request_rate_limit' }))
    expect((await patientFetch(URL_ + path)).status).toBe(status)
  })
})

describe('pages', () => {
  const files = ['app', 'components'].flatMap((dir) =>
    readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter((f) => f.endsWith('.tsx'))
      .map((f) => join(dir, f).replaceAll('\\', '/'))
  )
  const reading = files.filter((f) => readFileSync(f, 'utf8').includes("from '@/lib/supabase/server'"))

  it('read with createPageClient(), or an outage looks like an empty page', () => {
    expect(reading.length).toBeGreaterThan(25)
    // The layout must not fail: the error page sits in it.
    expect(reading.filter((f) => /\bcreateClient\b/.test(readFileSync(f, 'utf8')))).toEqual(['app/layout.tsx'])
  })
})
