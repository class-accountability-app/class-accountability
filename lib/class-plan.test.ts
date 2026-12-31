import { describe, expect, it } from 'vitest'
import {
  CLASS_PLAN_PRICE_YEN,
  invoiceRequestHref,
  isPlanKind,
  planView,
  termEndOf,
  exampleTerm,
  termStartOf,
  type ClassPlanStatus,
} from './class-plan'

const base: ClassPlanStatus = {
  kind: null,
  term_start: '2026-10-01',
  term_end: '2027-03-31',
  covered_until: null,
  free_available: false,
}

describe('exampleTerm', () => {
  it('is the semester of today, named after the year it starts in', () => {
    expect(exampleTerm('2027-01-01')).toEqual({ year: '2026', season: 'fall' })
    expect(exampleTerm('2027-04-01')).toEqual({ year: '2027', season: 'spring' })
    expect(exampleTerm('2027-10-01')).toEqual({ year: '2027', season: 'fall' })
  })
})

describe('termStartOf / termEndOf', () => {
  it('matches public.term_start() in 0057', () => {
    expect(termStartOf('2026-12-18')).toBe('2026-10-01')
    expect(termStartOf('2027-01-05')).toBe('2026-10-01')
    expect(termStartOf('2027-03-31')).toBe('2026-10-01')
    expect(termStartOf('2027-04-01')).toBe('2027-04-01')
    expect(termStartOf('2027-09-30')).toBe('2027-04-01')
    expect(termStartOf('2027-10-01')).toBe('2027-10-01')
  })

  it('ends a semester on 30 September or 31 March', () => {
    expect(termEndOf('2027-04-01')).toBe('2027-09-30')
    expect(termEndOf('2026-10-01')).toBe('2027-03-31')
  })
})

describe('planView', () => {
  it('offers nothing when the class is covered', () => {
    for (const kind of ['license', 'free', 'paid', 'invoice', 'legacy'] as const) {
      expect(planView({ ...base, kind, covered_until: '2027-03-31' })).toEqual({
        covered: true,
        canUseFree: false,
        canPay: false,
      })
    }
  })

  it('offers the free class only while it is unused', () => {
    expect(planView({ ...base, free_available: true })).toEqual({ covered: false, canUseFree: true, canPay: true })
    expect(planView(base)).toEqual({ covered: false, canUseFree: false, canPay: true })
  })
})

describe('isPlanKind', () => {
  it('accepts only the five kinds', () => {
    expect(isPlanKind('free')).toBe(true)
    expect(isPlanKind('license')).toBe(true)
    expect(isPlanKind('trial')).toBe(false)
    expect(isPlanKind(null)).toBe(false)
  })
})

describe('invoiceRequestHref', () => {
  it('writes to the contact address with an encoded subject and body', () => {
    const href = invoiceRequestHref('請求書：統計 201', 'Class ID: abc\nSemester: 2026-10-01')
    expect(href.startsWith('mailto:contact@study-pods.org?subject=')).toBe(true)
    expect(href).toContain(encodeURIComponent('請求書：統計 201'))
    expect(href).toContain('&body=' + encodeURIComponent('Class ID: abc\nSemester: 2026-10-01'))
  })

  it('keeps the price the author chose', () => {
    expect(CLASS_PLAN_PRICE_YEN).toBe(3000)
  })
})
