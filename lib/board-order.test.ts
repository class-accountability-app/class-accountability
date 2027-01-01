import { describe, expect, it } from 'vitest'
import { announcementsFirst, splitFinished } from './board-order'

describe('announcementsFirst', () => {
  const now = new Date('2026-12-31T03:00:00Z')
  const at = (created_at: string) => ({ created_at })

  it('keeps an announcement above my tasks for a week', () => {
    expect(announcementsFirst([at('2026-12-31T02:00:00Z')], now)).toBe(true)
    // Tokyo days: 24 December 00:30 in Tokyo is seven days ago.
    expect(announcementsFirst([at('2026-12-23T15:30:00Z')], now)).toBe(true)
    expect(announcementsFirst([at('2026-12-23T14:30:00Z')], now)).toBe(false)
  })

  it('looks at the newest of several, and is false without any', () => {
    expect(announcementsFirst([at('2026-12-30T00:00:00Z'), at('2026-10-01T00:00:00Z')], now)).toBe(true)
    expect(announcementsFirst([], now)).toBe(false)
  })
})

describe('splitFinished', () => {
  // 1 January 00:10 in Tokyo.
  const now = new Date('2026-12-31T15:10:00Z')
  const task = (id: string, status: 'todo' | 'doing' | 'done') => ({ id, status })
  const doneAt = new Map<string, string | null>([
    ['open', null],
    ['late', '2026-12-31T14:50:00Z'],
    ['today', '2026-12-31T15:05:00Z'],
    ['before0044', null],
    ['reopened', '2026-12-20T00:00:00Z'],
  ])

  it('puts what was finished before today, in Tokyo, at the end', () => {
    const tasks = [task('late', 'done'), task('open', 'todo'), task('today', 'done'), task('before0044', 'done'), task('reopened', 'doing')]
    const { current, finished } = splitFinished(tasks, doneAt, now)
    expect(current.map((x) => x.id)).toEqual(['open', 'today', 'reopened'])
    expect(finished.map((x) => x.id)).toEqual(['late', 'before0044'])
  })

  it('folds nothing when the days could not be read', () => {
    const tasks = [task('late', 'done')]
    expect(splitFinished(tasks, new Map(), now)).toEqual({ current: tasks, finished: [] })
  })
})
