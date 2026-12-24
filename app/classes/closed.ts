import type { createClient } from '@/lib/supabase/server'

type Supabase = Awaited<ReturnType<typeof createClient>>

// When each of my classes was closed (0064); open classes are left out. Read
// on its own, so every page still loads before the migration adds the column:
// then `stored` is false and no class counts as closed. RLS shows only
// classes I am in.
export async function loadClosedClasses(supabase: Supabase): Promise<{ closed: Map<string, string>; stored: boolean }> {
  const { data, error } = await supabase.from('classes').select('id, closed_at').not('closed_at', 'is', null)
  if (error) return { closed: new Map(), stored: false }
  return { closed: new Map((data as { id: string; closed_at: string }[]).map((c) => [c.id, c.closed_at])), stored: true }
}
