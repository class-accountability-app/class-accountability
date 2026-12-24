import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { createClient } from '@/lib/supabase/server'
import { RegisterTeacher } from '@/components/teacher/register-teacher'

// The teacher's step after the name (2026-12-24): what registering changes,
// then 登録して、クラスを作る. Choosing 先生 on /welcome only leads here; the
// account becomes a teacher's when this button is pressed (0059), because only
// the project owner can undo it. A new teacher can also be sent straight here
// (/welcome then skips the question).
export default async function TeacherStartPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const [{ data: profile }, t] = await Promise.all([
    supabase.from('profiles').select('can_create_classes').eq('id', user.id).maybeSingle(),
    getTranslations('welcome.teacherStart'),
  ])
  if (profile?.can_create_classes) redirect('/classes#create-class')

  return (
    <div className="flex flex-1 flex-col px-4 pt-7 pb-8 sm:px-6">
      <div className="mx-auto flex w-full max-w-md flex-col gap-7">
        <div>
          <p className="font-meta text-[13px] leading-7 text-muted">{t('eyebrow')}</p>
          <h1 id="teacher-start-title" className="font-heading text-[28px] leading-tight font-bold text-ink lg:text-[36px]">
            {t('title')}
          </h1>
        </div>
        <div className="rule-card px-5 py-5">
          <RegisterTeacher titleId="teacher-start-title" cancelLabel={t('later')} cancelHref="/" />
        </div>
        <p className="text-[13px] leading-6 text-muted">{t('laterNote')}</p>
      </div>
    </div>
  )
}
