import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UNDO_MS, forgetHandOver, lastHandOver, rememberHandOver, subscribeHandOver } from './handed-over'

const task = { taskId: 't1', title: '原稿', to: 'u2', toName: 'けん' }

describe('the last hand-over', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => {
    forgetHandOver()
    vi.useRealTimers()
  })

  it('is kept until it is taken back, and tells whoever shows it', () => {
    const told = vi.fn()
    const stop = subscribeHandOver(told)
    rememberHandOver(task)
    expect(lastHandOver()).toEqual(task)
    forgetHandOver()
    expect(lastHandOver()).toBeNull()
    expect(told).toHaveBeenCalledTimes(2)
    stop()
    rememberHandOver(task)
    expect(told).toHaveBeenCalledTimes(2)
  })

  it('goes after 15 minutes, counted from the newest one', () => {
    rememberHandOver(task)
    vi.advanceTimersByTime(UNDO_MS - 1000)
    rememberHandOver({ ...task, taskId: 't2' })
    vi.advanceTimersByTime(2000)
    expect(lastHandOver()?.taskId).toBe('t2')
    vi.advanceTimersByTime(UNDO_MS)
    expect(lastHandOver()).toBeNull()
  })
})
