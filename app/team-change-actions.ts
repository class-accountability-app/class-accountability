'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { toErrorKey, type ActionResult } from '@/lib/errors'

// わかりました on 「先生がチームを変更しました」 (0075): the note goes for good.
// The database deletes only the caller's own.
export async function seenTeamChange(classId: string): Promise<ActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('seen_team_change', { p_class: classId })
  if (error) return { error: toErrorKey('seenTeamChange', error) }
  revalidatePath('/')
  return { error: null }
}
