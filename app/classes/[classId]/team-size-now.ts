import type { createClient } from '@/lib/supabase/server'

// How many people are in my team in this class right now, me included; null
// when I have none or it can't be read. Asked again just before someone leaves:
// the last one out takes the team and its project along.
export async function myTeamSize(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  classId: string
): Promise<number | null> {
  const { data } = await supabase
    .from('pairing_members')
    .select('pairings!inner(class_id, status, pairing_members(user_id))')
    .eq('user_id', userId)
    .eq('pairings.class_id', classId)
    .eq('pairings.status', 'active')
    .limit(1)
    .maybeSingle<{ pairings: { pairing_members: unknown[] } }>()
  return data?.pairings.pairing_members.length ?? null
}
