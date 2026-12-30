import { describe, expect, it } from 'vitest'
import { announcementsFirst } from './board-order'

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
