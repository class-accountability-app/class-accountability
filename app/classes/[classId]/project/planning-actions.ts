'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { DB_CODES, toErrorKey, type ActionResult } from '@/lib/errors'
import { MEETING_NOTE_MAX } from '@/lib/planning'

// Planning tools on the team's side (0038): task order and meeting notes. RLS
// lets any team member do both; the database refuses loops (SP018) and changes
// to a finished project (SP016).

const PLANNING_ERRORS = {
  [DB_CODES.planningInvalid]: 'dependencyInvalid',
  [DB_CODES.uniqueViolation]: 'dependencyInvalid',
  [DB_CODES.projectFinished]: 'projectFinished',
  [DB_CODES.insufficientPrivilege]: 'notAllowed',
} as const

export async function addDependency(classId: string, taskId: string, dependsOn: string): Promise<ActionResult> {
  if (taskId === dependsOn) return { error: 'dependencyInvalid' }
  const supabase = await createClient()
  const { error } = await supabase.from('task_dependencies').insert({ task_id: taskId, depends_on: dependsOn })
  if (error) return { error: toErrorKey('addDependency', error, PLANNING_ERRORS) }
  revalidatePath(`/classes/${classId}/project`)
  return { error: null }
}

export async function removeDependency(classId: string, taskId: string, dependsOn: string): Promise<ActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.from('task_dependencies').delete().eq('task_id', taskId).eq('depends_on', dependsOn)
  if (error) return { error: toErrorKey('removeDependency', error, PLANNING_ERRORS) }
  revalidatePath(`/classes/${classId}/project`)
  return { error: null }
}

export async function saveMeetingNote(classId: string, pollId: string, body: string): Promise<ActionResult> {
  if ([...body].length > MEETING_NOTE_MAX) return { error: 'meetingNoteTooLong' }
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'signedOut' }
  // Not an upsert: that also sets poll_id on the existing row, and 0038 lets
  // nobody change which meeting a note belongs to, so every save was refused.
  const change = () =>
    supabase.from('meeting_notes').update({ body, updated_by: user.id }).eq('poll_id', pollId).select('poll_id')
  const changed = await change()
  let error = changed.error
  if (changed.data?.length === 0) {
    ;({ error } = await supabase.from('meeting_notes').insert({ poll_id: pollId, body, updated_by: user.id }))
    // A teammate wrote the first note a moment earlier: the last save wins.
    if (error?.code === DB_CODES.uniqueViolation) ({ error } = await change())
  }
  if (error) return { error: toErrorKey('saveMeetingNote', error, PLANNING_ERRORS) }
  revalidatePath(`/classes/${classId}/project/meetings/${pollId}`)
  return { error: null }
}
