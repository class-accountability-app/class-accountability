// Two people can have the same edit page open. A form sends every field, also
// the ones its writer never touched, so the later save used to put back what
// the other person had just changed. Each form therefore also sends what every
// field said when the page was opened (components/opened-fields.tsx), and only
// fields that differ from that are saved. If both changed the same field, the
// later save wins, as with anything the team shares.

export const OPENED_PREFIX = 'was_'

// `now`: what the database has at this moment, as the form would show it.
// `values`: what it will have after this save, to check as a whole.
// A form from before this (no opened values) counts as changed everywhere.
export function editedFields<F extends string>(
  form: FormData,
  now: Record<F, string>
): { values: Record<F, string>; changed: ReadonlySet<F> } {
  const values = { ...now }
  const changed = new Set<F>()
  for (const field of Object.keys(now) as F[]) {
    const typed = form.get(field)?.toString() ?? ''
    if (typed === form.get(OPENED_PREFIX + field)?.toString()) continue
    values[field] = typed
    changed.add(field)
  }
  return { values, changed }
}
