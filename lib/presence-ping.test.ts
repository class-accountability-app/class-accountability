import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { describe, expect, it, vi } from 'vitest'
import { touchPresence } from './presence-ping'

describe('touchPresence', () => {
  it('really sends the request', async () => {
    const fetch = vi.fn(async () => new Response('null', { status: 200, headers: { 'content-type': 'application/json' } }))
    await touchPresence(createClient('http://localhost:1', 'key', { global: { fetch } }))
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(String((fetch.mock.calls[0] as unknown[])[0])).toContain('/rest/v1/rpc/touch_presence')
  })

  it('does not throw when the request fails', async () => {
    const rpc = vi.fn(() => {
      throw new Error('offline')
    })
    await expect(touchPresence({ rpc } as never)).resolves.toBeUndefined()
  })
})

// `void supabase.rpc(…)` / `void supabase.from(…)` never sends anything.
describe('no query is built and dropped', () => {
  const files = ['app', 'components', 'lib'].flatMap((dir) =>
    (readdirSync(dir, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f)).map((f) => join(dir, f)),
  )
  it('finds the source files', () => expect(files.length).toBeGreaterThan(100))
  it('in any of them', () => {
    const dropped = files.filter((file) =>
      /void\s+supabase\s*\.(rpc|from)\(/.test(readFileSync(file, 'utf8').replace(/^\s*\/\/.*$/gm, '')),
    )
    expect(dropped).toEqual([])
  })
})
