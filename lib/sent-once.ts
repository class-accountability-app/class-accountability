import type { createClient } from './supabase/server'
import { isUuid } from './uuid'

// Something sent twice is saved once (0078). When the answer to a save is lost
// on the way, the person sees "this wasn't sent" and presses again. The browser
// gives what it saves its id (components/use-request-id.ts), and a second try
// brings the same one, so the database has that row already.

type Supabase = Awaited<ReturnType<typeof createClient>>

// The id a form brought. Anything that isn't one is left out: the database then
// makes an id itself, as before.
export const requestId = (raw: unknown): string | undefined => (isUuid(raw) ? raw : undefined)

// Asked when a save was refused: whether the first try had gone through. Any
// refusal can mean that, not only "this id exists": a limit counts the row that
// is there. The policies decide, so this only ever finds the person's own.
export async function wasSaved(
  supabase: Supabase,
  table: 'project_tasks' | 'nudges' | 'classes',
  id: string | undefined,
): Promise<boolean> {
  if (!id) return false
  const { data } = await supabase.from(table).select('id').eq('id', id).maybeSingle()
  return data !== null
}
