import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QUIET_CHECK_MS, askForToken, type Turnstile } from './bot-check'

type Options = Parameters<Turnstile['render']>[1]

function fake(width = 350) {
  let options: Options | undefined
  const turnstile = {
    render: vi.fn((_box: HTMLElement, o: Options): string | null => {
      options = o
      return 'w1'
    }),
    remove: vi.fn(),
  }
  const onAsk = vi.fn()
  const box = { clientWidth: width } as HTMLElement
  const token = askForToken(turnstile, box, { sitekey: 'key', language: 'ja', onAsk })
  return { turnstile, onAsk, token, options: options! }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('askForToken', () => {
  it('gives the token and removes the widget', async () => {
    const check = fake()
    check.options.callback('t1')
    await expect(check.token).resolves.toBe('t1')
    vi.runAllTimers()
    expect(check.turnstile.remove).toHaveBeenCalledWith('w1')
    expect(check.onAsk).not.toHaveBeenCalled()
  })

  it.each(['error-callback', 'timeout-callback', 'unsupported-callback'] as const)('gives nothing on %s', async (name) => {
    const check = fake()
    check.options[name]()
    await expect(check.token).resolves.toBeUndefined()
  })

  it('gives up on a check that never answers', async () => {
    const check = fake()
    vi.advanceTimersByTime(QUIET_CHECK_MS)
    await expect(check.token).resolves.toBeUndefined()
  })

  it('waits for a person who is asked to tap', async () => {
    const check = fake()
    check.options['before-interactive-callback']()
    expect(check.onAsk).toHaveBeenCalledOnce()
    vi.advanceTimersByTime(QUIET_CHECK_MS * 4)
    check.options.callback('t2')
    await expect(check.token).resolves.toBe('t2')
  })

  it('gives nothing when the widget can’t be drawn', async () => {
    const turnstile = { render: () => null, remove: vi.fn() }
    const options = { sitekey: 'key', language: 'ja', onAsk: () => {} }
    await expect(askForToken(turnstile, { clientWidth: 350 } as HTMLElement, options)).resolves.toBeUndefined()
  })

  it('uses the small widget on a very narrow phone', () => {
    expect(fake(280).options.size).toBe('compact')
    expect(fake(350).options.size).toBe('flexible')
  })
})
