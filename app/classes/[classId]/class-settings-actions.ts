'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { DB_CODES, toErrorKey, type ActionResult } from '@/lib/errors'
import { CLASS_FIELDS, checkClassDetails } from '@/lib/class-details'
import { myTeamSize } from './team-size-now'

// Leaving, correcting, closing and deleting a class (0064). The database
// checks who may; these only turn its answers into clear messages. A class
// shows on Home, in the menu and on every page of its own, so each one
// refreshes the whole layout.
const refresh = () => revalidatePath('/', 'layout')

// このクラスを抜ける (a student), which also leaves their team in it. `alone`:
// the question said that the team goes too (as leavePod in ./actions.ts).
export async function leaveClass(classId: string, alone: boolean): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'signedOut' }
  if (!alone && (await myTeamSize(supabase, user.id, classId)) === 1) {
    revalidatePath(`/classes/${classId}`)
    return { error: 'teamOfOne' }
  }

  const { error } = await supabase.rpc('leave_class', { p_class: classId })
  if (error) return { error: toErrorKey('leaveClass', error, { [DB_CODES.organizerNoPod]: 'notInClass' }) }
  refresh()
  return { error: null }
}

// クラスから外す (the organizer).
export async function removeStudent(classId: string, userId: string): Promise<ActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('organizer_remove_student', { p_class: classId, p_user: userId })
  if (error) return { error: toErrorKey('removeStudent', error, { [DB_CODES.organizerNoPod]: 'studentNotInClass' }) }
  refresh()
  return { error: null }
}

export async function updateClass(classId: string, formData: FormData): Promise<ActionResult> {
  const { values, errors } = checkClassDetails(Object.fromEntries(CLASS_FIELDS.map((f) => [f, formData.get(f)])))
  const first = CLASS_FIELDS.map((f) => errors[f]).find(Boolean)
  if (first) return { error: first === 'required' ? 'classFieldsRequired' : first }

  const supabase = await createClient()
  const { error } = await supabase.rpc('update_class', {
    p_class: classId,
    p_name: values.name,
    p_university: values.university,
    p_term: values.term,
  })
  if (error) return { error: toErrorKey('updateClass', error, { [DB_CODES.checkViolation]: 'classFieldTooLong' }) }
  refresh()
  return { error: null }
}

export async function setClassClosed(classId: string, closed: boolean): Promise<ActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('set_class_closed', { p_class: classId, p_closed: closed })
  if (error) return { error: toErrorKey('setClassClosed', error) }
  refresh()
  return { error: null }
}

// 新しいコードにする (0065): the old class link, QR and code stop working, and
// so do the class's team codes, which let people into the class too.
export async function renewClassCode(classId: string): Promise<ActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('new_class_join_code', { p_class: classId })
  if (error) return { error: toErrorKey('renewClassCode', error) }
  refresh()
  return { error: null }
}

// Only a class without students and without a paid plan.
export async function deleteClass(classId: string): Promise<ActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('delete_class', { p_class: classId })
  if (error) return { error: toErrorKey('deleteClass', error, { [DB_CODES.classNotDeletable]: 'classNotDeletable' }) }
  refresh()
  return { error: null }
}
