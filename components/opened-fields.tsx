import { OPENED_PREFIX } from '@/lib/edit-form'

// Inside an edit form: what its fields said before this person changed them,
// so that saving doesn't undo what a teammate changed in another field
// (lib/edit-form.ts). Give it the same values as the fields' defaultValue: when
// the page refreshes, fields that weren't touched follow, and so do these.
export function OpenedFields({ values }: { values: Record<string, string> }) {
  return Object.entries(values).map(([field, value]) => <input key={field} type="hidden" name={OPENED_PREFIX + field} value={value} />)
}
