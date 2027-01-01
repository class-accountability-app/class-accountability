import { afterEach, describe, expect, it, vi } from 'vitest'
import { markLoginEnded } from './login-ended'
import { isTyping, refreshIfReachable } from './quiet-refresh'

afterEach(() => vi.unstubAllGlobals())

describe('refreshIfReachable', () => {
  const run = async (answer: () => Promise<{ ok: boolean }>) => {
    const refresh = vi.fn()
    vi.stubGlobal('fetch', vi.fn(answer))
    await refreshIfReachable(refresh)
    return refresh
  }

  it('loads the page again once the server has answered', async () => {
    expect(await run(async () => ({ ok: true }))).toHaveBeenCalledOnce()
  })

  it('keeps the page when nothing answers, or not properly', async () => {
    expect(await run(() => Promise.reject(new TypeError('Failed to fetch')))).not.toHaveBeenCalled()
    expect(await run(async () => ({ ok: false }))).not.toHaveBeenCalled()
  })

  it('keeps the page while the login has ended: loading again would lead to /login', async () => {
    markLoginEnded(true)
    expect(await run(async () => ({ ok: true }))).not.toHaveBeenCalled()
    markLoginEnded(false)
    expect(await run(async () => ({ ok: true }))).toHaveBeenCalledOnce()
  })
})

describe('isTyping', () => {
  const field = (value: string, matches = true) => ({ matches: () => matches, value }) as unknown as Element

  it('is a field with something in it', () => {
    expect(isTyping(field('Half a sentence'))).toBe(true)
    expect(isTyping(field(''))).toBe(false)
    expect(isTyping(field('A button', false))).toBe(false)
    expect(isTyping(null)).toBe(false)
  })
})
