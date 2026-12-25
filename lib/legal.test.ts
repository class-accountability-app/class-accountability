import { describe, expect, it } from 'vitest'
import { LEGACY_FREE_UNTIL, sellerReady } from './legal'
import { termEndOf } from './class-plan'

describe('sellerReady', () => {
  it('has the seller filled in, so /legal is not a draft', () => {
    expect(sellerReady()).toBe(true)
  })

  it('needs a real name', () => {
    expect(sellerReady(null)).toBe(false)
    expect(sellerReady('')).toBe(false)
    expect(sellerReady('   ')).toBe(false)
    expect(sellerReady('山田 太郎')).toBe(true)
  })
})

describe('LEGACY_FREE_UNTIL', () => {
  it('is the end of the semester 0057 gave every existing class', () => {
    expect(LEGACY_FREE_UNTIL).toBe(termEndOf('2026-10-01'))
  })
})
