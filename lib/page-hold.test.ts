import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOLD_MS, pageHold } from './page-hold'

describe('pageHold', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('waits once per visit, with the same promise, and then lets the loading page show', async () => {
    const wait = pageHold('/settings', 1000)
    expect(wait).toBeInstanceOf(Promise)
    expect(pageHold('/settings', 1000 + HOLD_MS - 1)).toBe(wait)
    expect(pageHold('/settings', 1000 + HOLD_MS)).toBeNull()

    let over = false
    void wait!.then(() => (over = true))
    await vi.advanceTimersByTimeAsync(HOLD_MS - 1)
    expect(over).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(over).toBe(true)
  })

  it('starts again for another page, and for the same page later on', () => {
    const first = pageHold('/nudges', 10_000)
    const other = pageHold('/classes', 10_100)
    expect(other).toBeInstanceOf(Promise)
    expect(other).not.toBe(first)
    expect(pageHold('/classes', 60_000)).toBeInstanceOf(Promise)
  })
})
