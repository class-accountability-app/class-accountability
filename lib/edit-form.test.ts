import { describe, expect, it } from 'vitest'
import { editedFields } from './edit-form'

const form = (fields: Record<string, string>) => {
  const data = new FormData()
  for (const [name, value] of Object.entries(fields)) data.set(name, value)
  return data
}

describe('editedFields', () => {
  it('leaves what a teammate changed meanwhile, in a field this person did not touch', () => {
    const { values, changed } = editedFields(
      form({ title: 'Slides', was_title: 'Slides', due: '2027-03-01', was_due: '' }),
      { title: 'Slides, final', due: '' }
    )
    expect(values).toEqual({ title: 'Slides, final', due: '2027-03-01' })
    expect([...changed]).toEqual(['due'])
  })

  it('takes the later one when both changed the same field, and can empty a field', () => {
    const { values, changed } = editedFields(form({ title: 'B', was_title: 'A', due: '', was_due: '2027-03-01' }), { title: 'C', due: '2027-03-01' })
    expect(values).toEqual({ title: 'B', due: '' })
    expect([...changed]).toEqual(['title', 'due'])
  })

  it('saves everything from a page opened before this', () => {
    expect([...editedFields(form({ title: 'A', due: '' }), { title: 'B', due: '2027-03-01' }).changed]).toEqual(['title', 'due'])
  })
})
