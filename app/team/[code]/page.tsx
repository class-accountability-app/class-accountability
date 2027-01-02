import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { createPageClient } from '@/lib/supabase/server'
import { EmptyState, emptyActionClass } from '@/components/empty-state'
import { StudentsOnly } from '@/components/teacher/students-only'
import { accountType } from '@/lib/account-type'
import { TeamJoinForm } from './team-join-form'
import { isTeamFull, teamLimitOf } from '@/lib/team-size'
import { pageTitle } from '@/lib/page-title'

export const generateMetadata = () => pageTitle('team')

type PodByCode = {
  pod_id: string
  class_id: string
  class_name: string
  member_count: number
  is_member: boolean
  in_class: boolean
  // 0053; missing before that migration (then the old cap of 6).
  team_limit?: number
  // 0074; missing before that migration (then the button, as before).
  takes_students?: boolean
}

// /team/{code}, from a teammate's QR or code (0028). Logged out, the proxy
// sends the student to /login?next=/team/{code} (and /welcome first without a
// name); both come back here. pod_by_join_code shows the class and how many
// are in the team, never names. Already in it: straight to the project.
export default async function TeamJoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const supabase = await createPageClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect(`/login?next=${encodeURIComponent(`/team/${code}`)}`)

  const [{ data: team }, { data: profile }, t, tErrors] = await Promise.all([
    supabase.rpc('pod_by_join_code', { code }).maybeSingle<PodByCode>(),
    supabase.from('profiles').select('can_create_classes, is_student').eq('id', user.id).maybeSingle(),
    getTranslations('teamJoin'),
    getTranslations('errors'),
  ])

  if (!team) {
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

  if (team.is_member) redirect(`/classes/${team.class_id}/project`)

  // One from before 0072 may study in this class and can still join its teams.
  if (accountType(profile) === 'teacher' && !team.in_class) return <StudentsOnly eyebrow={t('eyebrow')} />

  const limit = teamLimitOf(team.team_limit)
  const full = isTeamFull(Number(team.member_count), limit)
  // Someone new to the class can't come in by its teams either, while the class
  // has no plan or is closed.
  const noNewStudents = !team.in_class && team.takes_students === false
  return (
    <div className="flex flex-1 flex-col px-4 pt-7 pb-8 sm:px-6">
      <div className="mx-auto mt-7 flex w-full max-w-md flex-col gap-3.5 rule-card px-[22px] py-7">
        <p className="font-meta text-[13px] text-muted">{t('eyebrow')}</p>
        <h1 className="font-heading text-[28px] leading-tight font-bold text-ink lg:text-[36px]">
          {t('title', { className: team.class_name })}
        </h1>
        <p className="-mt-1.5 font-meta text-[13px] text-muted">{t('meta', { count: Number(team.member_count) })}</p>
        <p className="text-[15px] leading-7 text-ink/85">
          {noNewStudents ? tErrors('classNeedsPlan') : full ? t('full', { max: limit }) : t('body')}
        </p>
        {!team.in_class && !full && !noNewStudents && <p className="text-[13px] leading-7 text-muted">{t('alsoJoinsClass')}</p>}
        {full || noNewStudents ? (
          <Link href="/" className={emptyActionClass}>
            {t('home')}
          </Link>
        ) : (
          <TeamJoinForm code={code} />
        )}
      </div>
    </div>
  )
}
