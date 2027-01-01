import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { createClient } from '@/lib/supabase/server'
import { safeNextPath } from '@/lib/auth/next-path'
import { accountType } from '@/lib/account-type'
import { CLASS_PLAN_PRICE_YEN } from '@/lib/class-plan'
import { joinCodeFromNext, otherRoleHref, startsFirstRun, welcomeRole } from '@/lib/first-run'
import { readFirstRunFacts } from '@/lib/first-run-facts'
import { StepHead } from '@/components/first-run/step-head'
import { RoleQuestion } from './role-question'
import { WelcomeForm } from './welcome-form'
import { pageTitle } from '@/lib/page-title'

export const generateMetadata = () => pageTitle('welcome')

// takes_students: 0074; missing before that migration.
type ClassByCode = { name: string; term: string; takes_students?: boolean }

// Screen 03, step 1 of the first-run flow. The proxy sends every student who
// hasn't chosen a display name here first (lib/supabase/middleware.ts), with
// the page they wanted in `next`. When that is a class invitation, this screen
// names the class and one button saves the name and joins it. The step count
// shows only when the student has nothing yet (lib/first-run.ts), because only
// then do the pod and target steps follow.
//
// Anyone who didn't come by an invitation is first asked whether they study
// or teach (2026-12-24, role-question.tsx; rules in lib/first-run.ts). The
// button registers the account as that, for good (0072), so the screen says so
// and offers the other way; a teacher also reads what that means and costs.
export default async function WelcomePage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[]; role?: string | string[] }>
}) {
  const { next: rawNext, role: rawRole } = await searchParams
  const next = safeNextPath(typeof rawNext === 'string' ? rawNext : null)

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  const code = joinCodeFromNext(next)
  const [{ data: profile }, { data: cls }, facts, t] = await Promise.all([
    supabase.from('profiles').select('display_name, name_chosen_at, can_create_classes, is_student').eq('id', user.id).single(),
    // class_by_join_code (0012) names a class to someone who isn't in it yet.
    code
      ? supabase.rpc('class_by_join_code', { code }).maybeSingle<ClassByCode>()
      : Promise.resolve({ data: null }),
    readFirstRunFacts(supabase, user.id),
    getTranslations('welcome'),
  ])

  // Already chosen (e.g. an old bookmark to /welcome): carry on.
  const type = accountType(profile)
  if (!profile || (profile.name_chosen_at && type)) {
    redirect(next)
  }

  const role = type ?? welcomeRole(next, rawRole)
  if (role === null) {
    return (
      <div className="flex flex-1 flex-col px-4 pt-7 pb-8 sm:px-6">
        <div className="mx-auto flex w-full max-w-md flex-col gap-7">
          <RoleQuestion next={next} />
        </div>
      </div>
    )
  }

  // A class that takes nobody new right now (no plan, or closed): the button
  // only saves the name, and the invitation then says why (/join/{code}).
  const joining = cls !== null && role === 'student' && cls.takes_students !== false
  return (
    <div className="flex flex-1 flex-col px-4 pt-7 pb-8 sm:px-6">
      <div className="mx-auto flex w-full max-w-md flex-col gap-7">
        {joining && startsFirstRun(facts) && <StepHead step={1} />}
        <div>
          <p className="font-meta text-[13px] leading-7 text-muted">
            {joining ? t('classLine', { className: cls.name, term: cls.term }) : t('eyebrow')}
          </p>
          <h1 className="font-heading text-[28px] leading-tight font-bold text-ink lg:text-[36px]">{t('title')}</h1>
        </div>
        <p className="text-[15px] leading-7 text-ink/85">{t(role === 'teacher' ? 'bodyTeacher' : 'body', { current: profile.display_name })}</p>
        {role === 'teacher' && (
          <section aria-labelledby="teacher-points" className="rule-card flex flex-col gap-2 px-5 py-5">
            <h2 id="teacher-points" className="text-[15px] font-semibold text-ink">
              {t('teacher.heading')}
            </h2>
            <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm leading-6 text-ink">
              <li>{t('teacher.pointCreate')}</li>
              <li>{t('teacher.pointSee')}</li>
              <li>{t('teacher.pointPlan', { price: CLASS_PLAN_PRICE_YEN })}</li>
              <li>{t('teacher.pointNoStudent')}</li>
            </ul>
          </section>
        )}
        <WelcomeForm currentName={profile.display_name} next={next} joining={joining} role={role} />
        {type === null && (
          <div className="-mt-3.5 flex flex-col gap-1">
            <p className="text-[13px] leading-6 text-muted">{t(`role.final.${role}`)}</p>
            <Link
              href={otherRoleHref(next, role)}
              className="inline-flex min-h-11 items-center self-start text-sm font-semibold text-accent-text underline underline-offset-4"
            >
              {t(role === 'teacher' ? 'role.changeFromTeacher' : 'role.changeFromStudent')}
            </Link>
          </div>
        )}
      </div>
    </div>
  )
}
