import { describe, expect, it } from 'vitest'
import { isRecentFinish, reachedTarget, teamBar, teamDone, unseenFinishes } from './celebrate'

describe('the team’s bar', () => {
  it('grows by the task just finished', () => {
    expect(teamBar(teamDone(['done', 'todo', 'done', 'doing']))).toEqual({ from: 0.25, to: 0.5 })
    expect(teamBar(teamDone(['done', 'done']))).toEqual({ from: 0.5, to: 1 })
  })

  it('is left out for one task, no numbers, or numbers from before the finish', () => {
    expect(teamBar(teamDone(['done']))).toBeNull()
    expect(teamBar(undefined)).toBeNull()
    expect(teamBar(teamDone(['todo', 'doing']))).toBeNull()
  })
})

describe('isRecentFinish', () => {
  const now = new Date('2026-12-17T03:00:00Z')
  it('is true within 14 days and false after, or without a time', () => {
    expect(isRecentFinish('2026-12-16T03:00:00Z', now)).toBe(true)
    expect(isRecentFinish('2026-12-03T03:00:00Z', now)).toBe(true)
    expect(isRecentFinish('2026-12-02T02:59:00Z', now)).toBe(false)
    expect(isRecentFinish(null, now)).toBe(false)
    expect(isRecentFinish('not a date', now)).toBe(false)
  })
})

describe('unseenFinishes', () => {
  const t = (id: string) => ({ id, title: `T${id}` })

  it('celebrates nothing on the first visit and remembers what is done', () => {
    expect(unseenFinishes(null, [t('a'), t('b')])).toEqual({ celebrate: [], remember: ['a', 'b'] })
  })

  it('celebrates only the tasks not seen before, newest first, and remembers them', () => {
    const r = unseenFinishes(['a'], [t('c'), t('b'), t('a')])
    expect(r.celebrate.map((x) => x.id)).toEqual(['c', 'b'])
    expect(r.remember).toEqual(['c', 'b', 'a'])
  })

  it('celebrates nothing when everything was seen (a task celebrated on logging)', () => {
    expect(unseenFinishes(['a', 'b'], [t('a')]).celebrate).toEqual([])
  })

  it('keeps at most 200 ids', () => {
    const stored = Array.from({ length: 200 }, (_, i) => `s${i}`)
    const r = unseenFinishes(stored, [t('new')])
    expect(r.remember).toHaveLength(200)
    expect(r.remember[0]).toBe('new')
  })
})

describe('reachedTarget', () => {
  it('is true only on the step that crosses the target', () => {
    expect(reachedTarget(4, 10, 10)).toBe(true)
    expect(reachedTarget(9, 12, 10)).toBe(true)
    expect(reachedTarget(0, 10, 10)).toBe(true)
  })

  it('is false below the target, or once already past it', () => {
    expect(reachedTarget(2, 9, 10)).toBe(false)
    expect(reachedTarget(10, 13, 10)).toBe(false)
    expect(reachedTarget(12, 15, 10)).toBe(false)
  })

  it('is false without a target', () => {
    expect(reachedTarget(0, 500, null)).toBe(false)
    expect(reachedTarget(0, 5, 0)).toBe(false)
  })
})
