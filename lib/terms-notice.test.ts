import { describe, expect, it } from 'vitest'
import { TERMS_EFFECTIVE, TERMS_NOTICE_UNTIL, showTermsNotice } from './terms-notice'

describe('showTermsNotice', () => {
  it('shows before and after the terms take effect, until the end of March 2027', () => {
    expect(showTermsNotice('2026-12-19')).toBe(true)
    expect(showTermsNotice(TERMS_EFFECTIVE)).toBe(true)
    expect(showTermsNotice(TERMS_NOTICE_UNTIL)).toBe(true)
    expect(showTermsNotice('2027-04-01')).toBe(false)
  })
})
