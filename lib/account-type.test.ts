import { describe, expect, it } from 'vitest'
import { accountType } from './account-type'

describe('accountType', () => {
  it('reads the two flags of a profile', () => {
    expect(accountType({ can_create_classes: true, is_student: false })).toBe('teacher')
    expect(accountType({ can_create_classes: false, is_student: true })).toBe('student')
  })

  it('is null before the question is answered, or without a profile', () => {
    expect(accountType({ can_create_classes: false, is_student: false })).toBeNull()
    expect(accountType(null)).toBeNull()
  })
})
