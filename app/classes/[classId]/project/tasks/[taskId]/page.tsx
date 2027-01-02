import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getLocale, getTranslations } from 'next-intl/server'
import type { Locale } from '@/i18n/config'
import { createPageClient } from '@/lib/supabase/server'
import { formatDateTime } from '@/lib/date'
import { loadMyPodProject, type TaskRow } from '../../load'
import { DeleteTask, EditTaskForm } from './edit-task-form'
import { Entries } from './entries'
import { pageTitle } from '@/lib/page-title'

export const generateMetadata = () => pageTitle('editTask')

const ENTRIES_SHOWN = 50

// タスクを編集 (0063): the task's name, goal and due day for anyone in the
// team, my own entries on it to correct, and deleting it. What I may delete or
// correct is the database's answer (can_delete_task, can_correct_progress).
export default async function EditTaskPage({ params }: { params: Promise<{ classId: string; taskId: string }> }) {
  const { classId, taskId } = await params
  const supabase = await createPageClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  if (!/^[0-9a-f-]{36}$/i.test(taskId)) notFound()

  const [t, tProject, tCommon, locale] = await Promise.all([
    getTranslations('taskEdit'),
    getTranslations('project'),
    getTranslations('common'),
    getLocale() as Promise<Locale>,
  ])
  // The task's own project, whichever one the board is on (as on …/link).
  const { data: taskProject } = await supabase.from('project_tasks').select('project_id').eq('id', taskId).maybeSingle()
  const pod = await loadMyPodProject(supabase, classId, user.id, tCommon('unknownPerson'), taskProject?.project_id)
  if (!pod?.project) redirect(`/classes/${classId}/project`)

  const [{ data: task }, { data: source }, { data: canDelete }, { data: canCorrect }, { data: entryRows }] = await Promise.all([
    supabase
      .from('project_tasks')
      .select('id, title, owner_id, metric, unit, target_amount, status, due, input_mode')
      .eq('id', taskId)
      .eq('project_id', pod.project.id)
      .maybeSingle<TaskRow>(),
    supabase.from('task_sources').select('task_id').eq('task_id', taskId).maybeSingle(),
    supabase.rpc('can_delete_task', { p_task: taskId }),
    supabase.rpc('can_correct_progress', { p_task: taskId }),
    supabase
      .from('task_progress')
      .select('id, progress_value, note, logged_at')
      .eq('task_id', taskId)
      .eq('user_id', user.id)
      .eq('source', 'manual')
      .order('logged_at', { ascending: false })
      .limit(ENTRIES_SHOWN),
  ])
  if (!task) notFound()

  const number = new Intl.NumberFormat(locale)
  const now = new Date()
  const entries = (entryRows ?? []).map((e) => {
    const value = Number(e.progress_value)
    return {
      id: e.id as string,
      value: String(value),
      amount: `+${task.metric === 'characters' ? tProject('valueCharsNoGoal', { total: number.format(value) }) : tProject('valueCountNoGoal', { total: number.format(value), unit: task.unit ?? '' })}`,
      when: formatDateTime(e.logged_at, locale, now),
      note: e.note as string | null,
    }
  })
  const ownerName = pod.members.find((m) => m.id === task.owner_id)?.name ?? null
  const mine = task.owner_id === user.id
  // Entries matter to whoever logs here; a teammate just editing the name of
  // my task doesn't need an empty list.
  const showEntries = task.metric !== 'status' && task.input_mode === 'manual' && (mine || entries.length > 0)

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
          <p className="font-meta text-[13px] leading-7 text-muted [overflow-wrap:anywhere]">{pod.project.title}</p>
          <h1 className="font-heading text-[28px] leading-tight font-bold text-ink lg:text-[36px]">{t('pageTitle')}</h1>
          {!mine && (
            <p className="pt-1 text-sm leading-7 text-muted">{ownerName ? t('ownedBy', { name: ownerName }) : tProject('unassigned')}</p>
          )}
        </div>

        <EditTaskForm
          classId={classId}
          task={{
            id: task.id,
            title: task.title,
            metric: task.metric,
            unit: task.unit,
            targetAmount: task.target_amount === null ? null : Number(task.target_amount),
            due: task.due,
          }}
        />

        {showEntries && (
          <section aria-labelledby="entries-heading" className="rule-card flex flex-col px-5 py-5">
            <h2 id="entries-heading" className="font-heading text-[17px] leading-7 font-bold text-ink">
              {t('entries.heading')}
            </h2>
            {source ? (
              <p className="text-sm leading-7 text-muted">{t('entries.fromGoogle')}</p>
            ) : (
              <>
                <p className="text-[13px] leading-7 text-muted">
                  {entries.length === ENTRIES_SHOWN ? t('entries.whyLatest', { count: ENTRIES_SHOWN }) : t('entries.why')}
                </p>
                {canCorrect === true && <Entries classId={classId} entries={entries} metric={task.metric as 'count' | 'characters'} unit={task.unit} />}
              </>
            )}
          </section>
        )}
        {task.input_mode === 'document' && <p className="px-0.5 text-[13px] leading-7 text-muted">{t('entries.fromText')}</p>}

        {canDelete === true ? (
          <DeleteTask
            classId={classId}
            taskId={task.id}
            title={task.title}
            body={t(task.input_mode === 'document' ? 'delete.bodyDocument' : source ? 'delete.bodyGoogle' : 'delete.body')}
          />
        ) : (
          // Mine or nobody's, and still refused: someone else's text hangs on it (0075).
          canDelete === false && (
            <p className="px-0.5 text-[13px] leading-7 text-muted">
              {t(mine || task.owner_id === null ? 'delete.holdsText' : 'delete.notAllowed')}
            </p>
          )
        )}
      </div>
    </div>
  )
}
