import { getTranslations } from 'next-intl/server'
import { NudgeButton } from '@/components/nudges/nudge-button'
import type { StuckTask } from '@/app/classes/[classId]/project/load'

// 「困っています」 (0047) where nobody misses it (2027-01-02): on Home and near
// the top of the board. It used to stand only on the task's own row, far down
// under the teammate's name. Only my teammates' tasks; my own row has 解決した.
export async function StuckCard({
  podId,
  me,
  projectId,
  tasks,
  names,
}: {
  podId: string
  me: string
  // The project on screen: a task of another one says which.
  projectId: string
  tasks: StuckTask[]
  names: ReadonlyMap<string, string>
}) {
  const theirs = tasks.filter((x) => x.ownerId !== me && names.has(x.ownerId))
  if (theirs.length === 0) return null
  const t = await getTranslations('project.stuck')
  return (
    <section aria-labelledby="stuck-heading" className="rule-card tint-hudson flex flex-col gap-3 px-5 py-5">
      <h2 id="stuck-heading" className="font-heading text-[17px] leading-7 font-bold text-ink">
        {t('heading')}
      </h2>
      <ul className="flex flex-col">
        {theirs.map((task) => {
          const name = names.get(task.ownerId)!
          return (
            <li key={task.id} className="flex flex-col gap-2 border-b border-dashed border-ink/15 py-3 first:pt-0 last:border-b-0 last:pb-0">
              <div>
                <p className="text-[13px] leading-6 text-ink [overflow-wrap:anywhere]">
                  {task.projectId === projectId
                    ? t('line', { name, title: task.title })
                    : t('lineIn', { name, title: task.title, project: task.projectTitle })}
                </p>
                <p className="text-[15px] leading-7 font-semibold text-ink [overflow-wrap:anywhere]">{task.note}</p>
              </div>
              <NudgeButton podId={podId} me={me} to={task.ownerId} name={name} full />
            </li>
          )
        })}
      </ul>
    </section>
  )
}
