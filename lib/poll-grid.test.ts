import { describe, expect, it } from 'vitest'
import { gridTimes, isPastSlot, slotKey, sortedKeys, splitSlotKey, weekBounds, weekDays } from './poll-grid'

describe('poll grid', () => {
  it('lists the seven days from the first', () => {
    expect(weekDays('2026-10-26')).toEqual([
      '2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01',
    ])
  })

  it('makes hourly and half-hourly rows from 8:00 to 21:xx', () => {
    expect(gridTimes(60)).toHaveLength(14)
    expect(gridTimes(60)[0]).toBe('08:00')
    expect(gridTimes(60).at(-1)).toBe('21:00')
    expect(gridTimes(30)).toHaveLength(28)
    expect(gridTimes(30).at(-1)).toBe('21:30')
  })

  it('round-trips keys and sorts them in time order', () => {
    const key = slotKey('2026-10-27', '16:00')
    expect(splitSlotKey(key)).toEqual({ date: '2026-10-27', time: '16:00' })
    expect(sortedKeys(['2026-10-28T09:00', '2026-10-27T16:00', '2026-10-27T09:30'])).toEqual([
      '2026-10-27T09:30', '2026-10-27T16:00', '2026-10-28T09:00',
    ])
  })

  it('treats a slot at or before now (Tokyo) as past', () => {
    const now = new Date('2026-10-30T07:00:00Z') // 16:00 JST
    expect(isPastSlot('2026-10-30T16:00', now)).toBe(true)
    expect(isPastSlot('2026-10-30T16:30', now)).toBe(false)
    expect(isPastSlot('2026-02-31T10:00', now)).toBe(true) // not a real day
  })

  it('starts today and goes up to 12 weeks ahead', () => {
    // A Friday: the first seven days end on Thursday, none of them over.
    expect(weekBounds(new Date('2026-10-30T07:00:00Z'))).toEqual({ first: '2026-10-30', last: '2027-01-22' })
  })

  it('starts tomorrow once today has no time left', () => {
    expect(weekBounds(new Date('2026-11-01T12:29:00Z')).first).toBe('2026-11-01') // 21:29 JST, 21:30 is still free
    expect(weekBounds(new Date('2026-11-01T12:30:00Z')).first).toBe('2026-11-02')
    expect(weekBounds(new Date('2026-11-01T14:59:00Z')).first).toBe('2026-11-02')
    expect(weekBounds(new Date('2026-11-01T15:00:00Z')).first).toBe('2026-11-02') // midnight: that day is today now
  })
})
