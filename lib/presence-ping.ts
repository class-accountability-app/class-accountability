import type { SupabaseClient } from '@supabase/supabase-js'

// "I'm here" (0035). A Supabase query is sent only once it is awaited (or
// .then()-ed): `void supabase.rpc(…)` builds it and never sends it, which is
// how the ping was lost until 2026-12-24. A failed ping is ignored; the next
// one comes in a minute.
export async function touchPresence(supabase: Pick<SupabaseClient, 'rpc'>): Promise<void> {
  try {
    await supabase.rpc('touch_presence')
  } catch {
    // Offline: nothing to do.
  }
}
