import { describe, expect, it } from 'vitest'
import { QUEUE_MAX_AGE_MS, afterSending, isOffline, sortQueue, type QueuedLog } from './offline-log'

const entry = (over: Partial<QueuedLog>): QueuedLog => ({
  clientId: 'c',
  userId: 'me',
  classId: 'k',
  taskId: 't',
  amount: '3',
  note: '',
  queuedAt: 1000,
  ...over,
})

describe('sortQueue', () => {
  it('never sends a refused entry again, and keeps it until it was read', () => {
    const now = QUEUE_MAX_AGE_MS + 5000
    const mine = entry({ clientId: 'a', queuedAt: now, refused: 'finished' })
    const old = entry({ clientId: 'b', queuedAt: 1, refused: 'notMine' })
    const other = entry({ clientId: 'c', queuedAt: now, userId: 'someone-else', refused: 'notMine' })
    const { send, refused, drop } = sortQueue([mine, old, other], 'me', now)
    expect(send).toEqual([])
    expect(refused.map((e) => e.clientId)).toEqual(['b', 'a'])
    expect(drop.map((e) => e.clientId)).toEqual(['c'])
  })

  it('sends my recent entries oldest first, and never drops an old one of mine silently', () => {
    const now = 10_000
    const a = entry({ clientId: 'a', queuedAt: 3000 })
    const b = entry({ clientId: 'b', queuedAt: 2000 })
    const other = entry({ clientId: 'o', userId: 'someone-else' })
    const old = entry({ clientId: 'x', queuedAt: now - QUEUE_MAX_AGE_MS - 1 })
    const { send, expired, drop } = sortQueue([a, b, other, old], 'me', now)
    expect(send.map((e) => e.clientId)).toEqual(['b', 'a'])
    expect(expired.map((e) => e.clientId)).toEqual(['x'])
    expect(drop.map((e) => e.clientId)).toEqual(['o'])
  })
})

describe('afterSending', () => {
  it('removes an entry that is saved', () => {
    expect(afterSending(null)).toBe('remove')
  })

  it('says why an entry is refused for good', () => {
    expect(afterSending('notOwnTask')).toEqual({ refused: 'notMine' })
    expect(afterSending('taskNotFound')).toEqual({ refused: 'notMine' })
    expect(afterSending('projectFinished')).toEqual({ refused: 'finished' })
    expect(afterSending('logAmountInvalid')).toEqual({ refused: 'invalid' })
    expect(afterSending('tooLong')).toEqual({ refused: 'invalid' })
  })

  it('keeps an entry after an error that may pass, and goes on with the next', () => {
    expect(afterSending('generic')).toBe('keep')
    // Any error nobody thought of here is kept too, never deleted.
    expect(afterSending('notAllowed')).toBe('keep')
  })

  it('stops when the other entries would be refused as well', () => {
    for (const error of ['signedOut', 'progressDailyLimit', 'rateLimited'] as const) {
      expect(afterSending(error), error).toBe('stop')
    }
  })
})

describe('isOffline', () => {
  it('is true only when the browser says so', () => {
    expect(isOffline({ onLine: false })).toBe(true)
    expect(isOffline({ onLine: true })).toBe(false)
    expect(isOffline(undefined)).toBe(false)
  })
})
