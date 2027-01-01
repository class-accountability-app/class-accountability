import type { createClient } from '@/lib/supabase/server'

type Supabase = Awaited<ReturnType<typeof createClient>>

// Someone who asked to join a team I am in (pod_invitations, kind 'request').
export type JoinRequest = { id: string; classId: string; name: string | null }

// What people are waiting for me to answer: requests to join my teams, and
// the classes where a team invited me. In all my classes for Home, or for one
// team on its board. RLS: a pending request is readable only by the person who
// asked and by the team's members, an invitation by its two sides and the team.
// Someone who has joined or started another team since is left out: the
// database would refuse to let them in (one team per class, SP002).
export async function loadAsks(
  supabase: Supabase,
  userId: string,
  podId?: string
): Promise<{ requests: JoinRequest[]; invitedTo: Set<string> }> {
  let query = supabase
    .from('pod_invitations')
    .select('id, kind, class_id, invitee_id, pairings!inner(status), profiles!pod_invitations_invitee_id_fkey(display_name)')
    .eq('status', 'pending')
    .eq('pairings.status', 'active')
    .order('created_at')
  if (podId) query = query.eq('pod_id', podId)
  const { data } = await query
  const rows = (data ?? []) as unknown as {
    id: string
    kind: 'invite' | 'request'
    class_id: string
    invitee_id: string
    profiles: { display_name: string } | null
  }[]

  const asking = rows.filter((r) => r.kind === 'request' && r.invitee_id !== userId)
  const { data: placed } = asking.length
    ? await supabase
        .from('pairing_members')
        .select('user_id, pairings!inner(class_id, status)')
        .in('user_id', asking.map((r) => r.invitee_id))
        .eq('pairings.status', 'active')
    : { data: [] }
  const inATeam = new Set(
    ((placed ?? []) as unknown as { user_id: string; pairings: { class_id: string } }[]).map((p) => `${p.pairings.class_id}:${p.user_id}`)
  )
  return {
    requests: asking
      .filter((r) => !inATeam.has(`${r.class_id}:${r.invitee_id}`))
      .map((r) => ({ id: r.id, classId: r.class_id, name: r.profiles?.display_name ?? null })),
    invitedTo: new Set(rows.filter((r) => r.kind === 'invite' && r.invitee_id === userId).map((r) => r.class_id)),
  }
}
