'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { DB_CODES, toErrorKey, type ActionResult } from '@/lib/errors'
import { requestId, wasSaved } from '@/lib/sent-once'
import { CLASS_FIELDS, checkClassDetails } from '@/lib/class-details'

export async function createClass(formData: FormData): Promise<ActionResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { error: 'signedOut' }
  }

  const { values, errors } = checkClassDetails(Object.fromEntries(CLASS_FIELDS.map((f) => [f, formData.get(f)])))
  const first = CLASS_FIELDS.map((f) => errors[f]).find(Boolean)
  if (first) return { error: first === 'required' ? 'classFieldsRequired' : first }

  // Only approved accounts create classes (0015); the insert policy enforces
  // it, this only gives a clear message instead of "not allowed".
  const { data: profile } = await supabase
    .from('profiles')
    .select('can_create_classes')
    .eq('id', user.id)
    .maybeSingle()
  if (!profile?.can_create_classes) {
    return { error: 'classCreateNotAllowed' }
  }

  const id = requestId(formData.get('id'))
  const { error } = await supabase
    .from('classes')
    .insert({ ...(id && { id }), ...values, created_by: user.id })

  if (error && !(await wasSaved(supabase, 'classes', id))) {
    return {
      error: toErrorKey('createClass', error, {
        [DB_CODES.insufficientPrivilege]: 'classCreateNotAllowed',
        [DB_CODES.dailyLimit]: 'classDailyLimit',
      }),
    }
  }

  // The creator is now its organizer (0015), so Home and the tab bar change too.
  revalidatePath('/', 'layout')
  return { error: null }
}
