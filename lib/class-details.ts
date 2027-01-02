import type { ErrorKey } from '@/lib/errors'
import { visibleText } from '@/lib/visible-text'

// A class's name, university and term, checked the same way when it is made
// and when it is corrected (update_class, 0064, checks them again).
export const CLASS_FIELDS = ['name', 'university', 'term'] as const
export type ClassField = (typeof CLASS_FIELDS)[number]
export type ClassDetails = Record<ClassField, string>

export const CLASS_FIELD_MAX = 100

// The trimmed values and, for each field that can't be saved, why.
export function checkClassDetails(raw: Partial<Record<ClassField, unknown>>): {
  values: ClassDetails
  errors: Partial<Record<ClassField, ErrorKey>>
} {
  const values = { name: '', university: '', term: '' }
  const errors: Partial<Record<ClassField, ErrorKey>> = {}
  for (const field of CLASS_FIELDS) {
    // A pasted line break or tab becomes a space: the database refuses it.
    const value = visibleText(String(raw[field] ?? '').replace(/\p{Cc}+/gu, ' '))
    values[field] = value
    if (!value) errors[field] = 'required'
    // Code points, like Postgres's char_length.
    else if ([...value].length > CLASS_FIELD_MAX) errors[field] = 'classFieldTooLong'
  }
  return { values, errors }
}
