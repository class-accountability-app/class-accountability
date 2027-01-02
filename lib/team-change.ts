import type { createClient } from '@/lib/supabase/server'

// What became of the team a student was in before the teacher changed it
// (0075): they had none, it goes on without them, or they were the last one
// and it went with its project.
export type OldTeam = 'none' | 'stays' | 'gone'

export type TeamChange = { classId: string; oldTeam: OldTeam; mates: string[] | null; hasTexts: boolean }

type Supabase = Awaited<ReturnType<typeof createClient>>

// The changes this student hasn't read yet, newest first, with where they are
// now. Nothing (also when it can't be read) is the usual answer, after one
// short question to the database.
export async function loadTeamChanges(supabase: Supabase, userId: string, unknownName: string): Promise<TeamChange[]> {
  const { data: rows } = await supabase.rpc('my_team_changes')
  const changes = (rows as { class_id: string; old_team: OldTeam }[] | null) ?? []
  if (changes.length === 0) return []

  const [{ data: pods }, { data: texts }] = await Promise.all([
    supabase
      .from('pairing_members')
      .select('pairings!inner(class_id, status, pairing_members(user_id, profiles(display_name)))')
      .eq('user_id', userId)
      .eq('pairings.status', 'active'),
    // My own texts. A task of a team I have left can't be read any more, so it
    // comes back empty beside its text.
    supabase.from('task_documents').select('task_id, project_tasks(id)').eq('user_id', userId).gt('char_count', 0),
  ])
  type Pod = { pairings: { class_id: string; pairing_members: { user_id: string; profiles: { display_name: string | null } | null }[] } }
  const members = new Map(((pods ?? []) as unknown as Pod[]).map((p) => [p.pairings.class_id, p.pairings.pairing_members]))
  const hasTexts = ((texts ?? []) as unknown as { project_tasks: unknown }[]).some((x) => x.project_tasks === null)
  return changes.map((c) => ({
    classId: c.class_id,
    oldTeam: c.old_team,
    mates: members.get(c.class_id)?.filter((m) => m.user_id !== userId).map((m) => m.profiles?.display_name ?? unknownName) ?? null,
    hasTexts,
  }))
}
