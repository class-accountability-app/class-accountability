import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { createPageClient } from '@/lib/supabase/server'
import { loadMyPodProject } from '../../load'
import { TaskForm } from './task-form'
import { pageTitle } from '@/lib/page-title'

export const generateMetadata = () => pageTitle('newTask')

// 新しいタスク (mockup view "newtask"). Any pod member adds a task and may give
// it to any member, or to nobody yet (0022: any member edits the task list).
export default async function NewTaskPage({ params }: { params: Promise<{ classId: string }> }) {
  const { classId } = await params
  const supabase = await createPageClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const [t, tCommon] = await Promise.all([getTranslations('project'), getTranslations('common')])

  const { data: myPod } = await supabase
    .from('pairing_members')
    .select('pairing_id, pairings!inner(class_id, status)')
    .eq('user_id', user.id)
    .eq('pairings.class_id', classId)
    .eq('pairings.status', 'active')
    .limit(1)
    .maybeSingle()
  if (!myPod) redirect(`/classes/${classId}/project`)

  const [{ data: project }, { data: memberRows }] = await Promise.all([
    // The project the board is on (a team can have several).
    loadMyPodProject(supabase, classId, user.id, tCommon('unknownPerson')).then((pod) => ({ data: pod?.project ?? null })),
    supabase
      .from('pairing_members')
      .select('user_id, joined_at, profiles(display_name)')
      .eq('pairing_id', myPod.pairing_id)
      .order('joined_at'),
  ])
  if (!project) redirect(`/classes/${classId}/project`)

  const members = (memberRows ?? []).map((m) => {
    const name = (m.profiles as unknown as { display_name: string } | null)?.display_name ?? tCommon('unknownPerson')
    return { id: m.user_id, name: m.user_id === user.id ? t('you', { name }) : name }
  })
  // Me first, so a task I add for myself is one tap.
  members.sort((a, b) => Number(b.id === user.id) - Number(a.id === user.id))

  return (
    <div className="flex flex-1 flex-col px-4 pt-7 pb-8 sm:px-6">
      <div className="mx-auto flex w-full max-w-md flex-col gap-5 md:max-w-xl">
        <Link
          href={`/classes/${classId}/project`}
          className="-ml-2 inline-flex min-h-11 items-center self-start rounded-full px-2 text-sm font-semibold text-ink hover:bg-surface-container"
        >
          {t('back')}
        </Link>
        <div className="px-0.5">
          <p className="font-meta text-[13px] leading-7 text-muted [overflow-wrap:anywhere]">{project.title}</p>
          <h1 className="font-heading text-[28px] leading-tight font-bold text-ink lg:text-[36px]">{t('newTask.pageTitle')}</h1>
        </div>
        <TaskForm classId={classId} projectId={project.id} members={members} defaultOwnerId={user.id} />
      </div>
    </div>
  )
}
