import { describe, expect, it } from 'vitest'
import { TERMS_EFFECTIVE, TERMS_NOTICE_UNTIL, showTeacherViewNotice, showTermsNotice } from './terms-notice'

describe('showTermsNotice', () => {
  it('shows before and after the terms take effect, until the end of March 2027', () => {
    expect(showTermsNotice('2026-12-19', '2026-12-01')).toBe(true)
    expect(showTermsNotice(TERMS_EFFECTIVE, '2026-12-01')).toBe(true)
    expect(showTermsNotice(TERMS_NOTICE_UNTIL, '2026-12-01')).toBe(true)
    expect(showTermsNotice('2027-04-01', '2026-12-01')).toBe(false)
  })

  it('leaves out accounts that agreed on the login page', () => {
    expect(showTermsNotice(TERMS_EFFECTIVE, '2026-12-25')).toBe(true)
    expect(showTermsNotice(TERMS_EFFECTIVE, '2026-12-26')).toBe(false)
  })
})

describe('showTeacherViewNotice', () => {
  it('is only for accounts from before the change', () => {
    expect(showTeacherViewNotice('2026-11-14')).toBe(true)
    expect(showTeacherViewNotice('2026-11-15')).toBe(false)
  })
})
