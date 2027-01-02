import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { createPageClient } from '@/lib/supabase/server'
import { loadMyPodProject } from '../load'
import { DeleteProject, EditProjectForm } from './project-forms'
import { pageTitle } from '@/lib/page-title'

export const generateMetadata = () => pageTitle('editProject')

// プロジェクトを編集 (0063): the project the board is on. Anyone in the team
// changes its name, deadline and check-in rhythm; deleting is for whoever
// started it, while nobody else has work in it (can_delete_project).
export default async function EditProjectPage({ params }: { params: Promise<{ classId: string }> }) {
  const { classId } = await params
  const supabase = await createPageClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const [t, tProject, tCommon] = await Promise.all([
    getTranslations('projectEdit'),
    getTranslations('project'),
    getTranslations('common'),
  ])
  const pod = await loadMyPodProject(supabase, classId, user.id, tCommon('unknownPerson'))
  if (!pod?.project) redirect(`/classes/${classId}/project`)
  const { project } = pod

  const [{ data: canDelete }, { data: origin }] = await Promise.all([
    supabase.rpc('can_delete_project', { p_project: project.id }),
    supabase.from('projects').select('created_by, class_project_id').eq('id', project.id).maybeSingle(),
  ])
  const fromTeacher = Boolean(origin?.class_project_id)

  return (
    <div className="flex flex-1 flex-col px-4 pt-7 pb-8 sm:px-6">
      <div className="mx-auto flex w-full max-w-md flex-col gap-7 md:max-w-xl">
        <Link
          href={`/classes/${classId}/project`}
          className="-mb-2 -ml-2 inline-flex min-h-11 items-center self-start rounded-full px-2 text-sm font-semibold text-ink hover:bg-surface-container"
        >
          {tProject('back')}
        </Link>
        <div className="px-0.5">
          <p className="font-meta text-[13px] leading-7 text-muted [overflow-wrap:anywhere]">{project.title}</p>
          <h1 className="font-heading text-[28px] leading-tight font-bold text-ink lg:text-[36px]">{t('pageTitle')}</h1>
        </div>
        {fromTeacher && (
          <p className="rule-card tint-rubble px-5 py-4 text-sm leading-7 text-ink">{t('fromTeacher')}</p>
        )}
        <EditProjectForm
          classId={classId}
          project={{ id: project.id, title: project.title, deadline: project.deadline, checkinEvery: project.checkin_every_days }}
        />
        {canDelete === true ? (
          <DeleteProject classId={classId} projectId={project.id} title={project.title} />
        ) : (
          canDelete === false && <p className="px-0.5 text-[13px] leading-7 text-muted">{t(fromTeacher ? 'delete.fromTeacher' : 'delete.notAllowed')}</p>
        )}
      </div>
    </div>
  )
}
