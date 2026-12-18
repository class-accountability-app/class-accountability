import type { createClient } from '@/lib/supabase/server'
import { isPlanKind, type ClassPlanStatus } from '@/lib/class-plan'

type Supabase = Awaited<ReturnType<typeof createClient>>

// The class's plan this semester (0057), for its organizer. Read on its own,
// so the page still loads before the migration: then this is null and the
// Plan card is hidden. Anyone but the organizer gets no row.
export async function loadClassPlan(supabase: Supabase, classId: string): Promise<ClassPlanStatus | null> {
  const { data, error } = await supabase
    .rpc('class_plan_status', { p_class: classId })
    .maybeSingle<{
      kind: string | null
      term_start: string
      term_end: string
      covered_until: string | null
      free_available: boolean
    }>()
  if (error || !data) return null
  return {
    kind: isPlanKind(data.kind) ? data.kind : null,
    term_start: data.term_start,
    term_end: data.term_end,
    covered_until: data.covered_until,
    free_available: !!data.free_available,
  }
}
