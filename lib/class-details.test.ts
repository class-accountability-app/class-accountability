import { describe, expect, it } from 'vitest'
import { CLASS_FIELD_MAX, checkClassDetails } from './class-details'

const ok = { name: '統計学 201', university: '桃山学院大学', term: '2026 秋学期' }

describe('checkClassDetails', () => {
  it('accepts and trims', () => {
    expect(checkClassDetails({ ...ok, name: '  統計学 201 ' })).toEqual({ values: ok, errors: {} })
  })

  it('names every empty field', () => {
    expect(checkClassDetails({ name: '  ', university: null }).errors).toEqual({
      name: 'required',
      university: 'required',
      term: 'required',
    })
  })

  it('turns a pasted line break into a space', () => {
    expect(checkClassDetails({ ...ok, name: '統計学\r\n201' }).values.name).toBe('統計学 201')
  })

  it('counts code points, as the database does', () => {
    expect(checkClassDetails({ ...ok, name: '🫛'.repeat(CLASS_FIELD_MAX) }).errors).toEqual({})
    expect(checkClassDetails({ ...ok, name: '🫛'.repeat(CLASS_FIELD_MAX + 1) }).errors).toEqual({ name: 'classFieldTooLong' })
  })
})
