import { afterEach, describe, expect, it, vi } from 'vitest'
import { markLoginEnded } from './login-ended'
import { holdsTypedText, isTyping, noteTyping, refreshIfReachable } from './quiet-refresh'

const getUser = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ auth: { getUser } }) }))

afterEach(() => vi.unstubAllGlobals())

const field = (value: string, matches = true) => ({ matches: () => matches, value, isConnected: true }) as unknown as HTMLInputElement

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

  it('asks for the login only while something typed is on the page, and keeps the page without one', async () => {
    const answers = async () => ({ ok: true })
    expect(await run(answers)).toHaveBeenCalledOnce()
    expect(getUser).not.toHaveBeenCalled()

    const note = field('Half a sentence')
    noteTyping({ target: note })
    getUser.mockResolvedValue({ data: { user: null } })
    expect(await run(answers)).not.toHaveBeenCalled()
    getUser.mockResolvedValue({ data: { user: { id: 'me' } } })
    expect(await run(answers)).toHaveBeenCalledOnce()

    // Sent: the field is empty again.
    note.value = ''
    getUser.mockResolvedValue({ data: { user: null } })
    expect(await run(answers)).toHaveBeenCalledOnce()
  })
})

describe('holdsTypedText', () => {
  it('forgets a field that is gone from the page, and what isn’t typed', () => {
    const note = { ...field('Half a sentence'), isConnected: true }
    noteTyping({ target: note as unknown as EventTarget })
    noteTyping({ target: field('on', false) })
    expect(holdsTypedText()).toBe(true)
    note.isConnected = false
    expect(holdsTypedText()).toBe(false)
  })
})

describe('isTyping', () => {
  it('is a field with something in it', () => {
    expect(isTyping(field('Half a sentence'))).toBe(true)
    expect(isTyping(field(''))).toBe(false)
    expect(isTyping(field('A button', false))).toBe(false)
    expect(isTyping(null)).toBe(false)
  })
})
