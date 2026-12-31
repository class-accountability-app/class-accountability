'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { toErrorKey, type ActionResult } from '@/lib/errors'
import { accountType } from '@/lib/account-type'
import { safeNextPath } from '@/lib/auth/next-path'
import { afterNameHref, joinCodeFromNext, welcomeHref, welcomeRole } from '@/lib/first-run'
import { joinClassAndGo } from '@/lib/join-class'
import { saveDisplayName } from '@/lib/save-display-name'

// Welcome (03): save the name and what the account is, a student or a teacher
// (0072), then carry on to the page they were heading for. When that page is a
// class invitation (/join/{code}), joining happens in the same step
// (「この名前で参加する」); the invitation page's own copy ("people in this class
// will see your name") is shown on this screen. If the join then fails,
// /join/{code} says why, so it is never a dead end.
export async function chooseNameAndJoin(formData: FormData): Promise<ActionResult> {
  const next = safeNextPath(formData.get('next')?.toString())
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'signedOut' }

  // An account that has a type keeps it, whatever the form says.
  const { data: profile } = await supabase
    .from('profiles')
    .select('can_create_classes, is_student')
    .eq('id', user.id)
    .maybeSingle()
  const role = accountType(profile) ?? welcomeRole(next, formData.get('role'))
  if (role === null) redirect(welcomeHref(next))

  const result = await saveDisplayName('chooseNameAndJoin', formData)
  if (result.error) return result

  // The database refuses the other type (SP028, SP029). Until this has worked
  // the proxy keeps leading here, so nobody is left without a type.
  const { error } = await supabase.rpc(role === 'teacher' ? 'become_organizer' : 'register_as_student')
  if (error) return { error: toErrorKey('chooseAccountType', error) }

  const code = role === 'student' ? joinCodeFromNext(next) : null
  if (code) await joinClassAndGo(supabase, user.id, code) // redirects on success
  redirect(afterNameHref(next, role))
}
