import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { createPageClient } from '@/lib/supabase/server'
import { startsFirstRun } from '@/lib/first-run'
import { readFirstRunFacts } from '@/lib/first-run-facts'
import { StepHead } from '@/components/first-run/step-head'
import { EmptyState, emptyActionClass } from '@/components/empty-state'
import { StudentsOnly } from '@/components/teacher/students-only'
import { accountType } from '@/lib/account-type'
import { JoinForm } from './join-form'
import { pageTitle } from '@/lib/page-title'

export const generateMetadata = () => pageTitle('join')

type ClassByCode = {
  id: string
  name: string
  university: string
  term: string
  member_count: number
  is_member: boolean
  // 0074; missing before that migration (then the button, as before).
  takes_students?: boolean
}

// Screen 04: /join/{code}, from the class link or its QR code.
// Logged out, the proxy sends the student to /login?next=/join/{code}; without
// a chosen name, to /welcome?next=… first (which then names the class and
// joins in one step). Both come back here when the join didn't happen there,
// e.g. an invalid code: this page then says what to do and offers Home.
// A student with a name and nothing else yet sees it as step 1 of 3.
export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const supabase = await createPageClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect(`/login?next=${encodeURIComponent(`/join/${code}`)}`)
  }

  // class_by_join_code (0012) shows a class and its member count to someone
  // who isn't in it yet; it never returns names.
  const [{ data: cls }, facts, { data: profile }, t, tErrors] = await Promise.all([
    supabase.rpc('class_by_join_code', { code }).maybeSingle<ClassByCode>(),
    readFirstRunFacts(supabase, user.id),
    supabase.from('profiles').select('can_create_classes, is_student').eq('id', user.id).maybeSingle(),
    getTranslations('join'),
    getTranslations('errors'),
  ])

  if (!cls) {
    return (
      <div className="flex flex-1 flex-col px-4 pt-7 pb-8 sm:px-6">
        <div className="mx-auto flex w-full max-w-md flex-col gap-5">
          <p className="font-meta text-[13px] text-muted">{t('eyebrow')}</p>
          <EmptyState
            illustration="notFound"
            title={t('invalidTitle')}
            headingLevel="h1"
            body={t('invalidBody')}
            action={
              <Link href="/" className={emptyActionClass}>
                {t('home')}
              </Link>
            }
          />
        </div>
      </div>
    )
  }

  if (cls.is_member) {
    redirect(`/classes/${cls.id}`)
  }

  if (accountType(profile) === 'teacher') return <StudentsOnly eyebrow={t('eyebrow')} />

  return (
    <div className="flex flex-1 flex-col px-4 pt-7 pb-8 sm:px-6">
      {startsFirstRun(facts) && cls.takes_students !== false && (
        <div className="mx-auto w-full max-w-md">
          <StepHead step={1} />
        </div>
      )}
      <div className="rule-card relative mx-auto mt-12 flex w-full max-w-md flex-col gap-3.5 px-[22px] py-7">
        {/* Masking tape, as in the mockup. */}
        <div
          aria-hidden
          className="absolute -top-[13px] left-1/2 -ml-[52px] h-[26px] w-[104px] -rotate-3 bg-[rgba(201,164,104,0.5)] bg-[repeating-linear-gradient(90deg,rgba(255,255,255,0.18)_0,rgba(255,255,255,0.18)_6px,transparent_6px,transparent_12px)]"
        />
        <p className="font-meta text-[13px] text-muted">{t('eyebrow')}</p>
        <h1 className="font-heading text-[28px] leading-tight font-bold text-ink lg:text-[36px]">{cls.name}</h1>
        <p className="-mt-1.5 font-meta text-[13px] text-muted">
          {t('meta', { term: cls.term, count: Number(cls.member_count) })}
        </p>
        {/* No plan this semester, or closed: said before a button that would
            only be refused. */}
        {cls.takes_students === false ? (
          <>
            <p className="mt-1.5 text-[15px] leading-[1.85] text-ink">{tErrors('classNeedsPlan')}</p>
            <Link href="/" className={emptyActionClass}>
              {t('home')}
            </Link>
          </>
        ) : (
          <>
            <p className="mt-1.5 text-[15px] leading-[1.85] text-ink/85">{t('body')}</p>
            <JoinForm code={code} />
          </>
        )}
      </div>
    </div>
  )
}
