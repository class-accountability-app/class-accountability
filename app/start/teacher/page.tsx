import { redirect } from 'next/navigation'
import { createPageClient } from '@/lib/supabase/server'
import { accountType } from '@/lib/account-type'
import { TEACHER_HOME_PATH } from '@/lib/first-run'

// Where 「先生としてはじめる」 on /teachers leads. Logged out, the proxy sends
// it through login, and a new account through /welcome, which registers it as a
// teacher (0072). So only accounts that have a type get here: a teacher goes on
// to create a class, and a student, who can't become a teacher, to Home.
export default async function TeacherStartPage() {
  const supabase = await createPageClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase
    .from('profiles')
    .select('can_create_classes, is_student')
    .eq('id', user.id)
    .maybeSingle()
  redirect(accountType(profile) === 'teacher' ? TEACHER_HOME_PATH : '/')
}
