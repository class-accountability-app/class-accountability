import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import type { Locale } from '@/i18n/config'
import { formatDate, formatTimeAgo } from '@/lib/date'
import { showsSlideRule } from '@/lib/google-links'
import { isOverdue } from '@/lib/project-stats'
import { ProgressBar } from '@/components/progress-bar'
import { primaryButtonClass, smallButtonClass } from '@/components/buttons'
import { SmallArrow } from '@/components/small-arrow'
import { OpenSourceButton } from '@/components/project/open-source-button'
import { STATUS_PILL_CLASS } from '../load'
import { ClaimButton, HandOverControl, MyTaskHead, StuckControl, WriteInAppButton } from '../task-controls'
import { TaskLog } from '../task-log'
import type { BoardTask, SourceRow } from './types'

// One task on the board, inside its owner's card. What shows depends on whose
// it is: mine gets the status control, my Google file (open, change, relink),
// 書く or ＋記録; a teammate's shows its status and number only (plus the group
// Doc's open button, which the team shares); a task nobody has gets 担当する
// until it is finished.
export async function BoardTaskRow({
  classId,
  userId,
  task,
  value,
  mine,
  unassigned,
  source,
  lastChecked,
  waitingTitles,
  teammates,
  stuckNote,
  locale,
  now,
}: {
  classId: string
  userId: string
  task: BoardTask
  // The task's number as text ("1,200 / 3,000字"), null for a status-only task.
  value: string | null
  mine: boolean
  unassigned: boolean
  source: SourceRow | undefined
  // When my linked file was last read; undefined for a task that isn't mine.
  lastChecked: string | null | undefined
  // Titles of the unfinished tasks this one waits for (0038).
  waitingTitles: string[]
  // The rest of the team, for 担当を変える on my own tasks.
  teammates: { id: string; name: string }[]
  // 「困っています」 (0047): the owner's note, null when the task isn't flagged.
  stuckNote: string | null
  locale: Locale
  now: Date
}) {
  const [t, tGoogle, tPlanning, tCommon] = await Promise.all([
    getTranslations('project'),
    getTranslations('google'),
    getTranslations('planning'),
    getTranslations('common'),
  ])
  const overdue = isOverdue(task, now)
  const boardPath = `/classes/${classId}/project`
  const linkHref = `${boardPath}/tasks/${task.id}/link`

  const open = task.status !== 'done'
  const canWrite = mine && task.inputMode === 'document'
  const canLog = mine && open && task.inputMode === 'manual' && !source && task.metric !== 'status'
  const canResolve = mine && open && stuckNote !== null
  const hasMore = mine && open && (stuckNote === null || task.inputMode === 'manual')
  // With controls of its own, a task has them on one line on a computer
  // (2026-12-31) and on two on a phone (2027-01-01): what I do most with the
  // Google file, then the fold with 編集. The due day then stands beside the
  // number. Without any, 編集 stands beside the due day.
  const canClaim = unassigned && open
  const controls = canWrite || canLog || canResolve || hasMore || canClaim
  const due = task.due && (
    <p className={`font-meta text-xs leading-7 ${overdue ? 'font-bold text-ink' : 'text-muted'}`}>
      {t(overdue ? 'overdueTask' : 'dueTask', { date: formatDate(task.due, locale) })}
    </p>
  )
  const editLink = (
    <Link
      href={`${boardPath}/tasks/${task.id}`}
      className={`${smallButtonClass} ml-auto shrink-0 ${controls ? 'lg:my-1.5' : ''} ${hasMore ? 'max-lg:absolute max-lg:top-0 max-lg:right-0' : ''}`}
    >
      {t('editTask')}
      <span className="sr-only"> {task.title}</span>
    </Link>
  )

  return (
    <li className="flex flex-col border-b border-dashed border-border py-0 last:border-b-0">
      {mine ? (
        <MyTaskHead classId={classId} userId={userId} taskId={task.id} title={task.title} status={task.status} />
      ) : (
        <div className="flex min-h-7 items-center justify-between gap-2.5">
          <span className="text-[15px] leading-7 font-semibold text-ink [overflow-wrap:anywhere]">{task.title}</span>
          <span className={`shrink-0 rounded-lg px-2 font-meta text-xs leading-5 font-bold ${STATUS_PILL_CLASS[task.status]}`}>
            {t(`status.${task.status}`)}
          </span>
        </div>
      )}
      {stuckNote !== null && (
        <p className="my-1 rounded-lg bg-tint-hudson px-3 py-1 text-sm leading-7 text-ink [overflow-wrap:anywhere]">
          <span className="font-bold">{t('stuck.flag')}</span> {stuckNote}
        </p>
      )}
      {(value || (controls && due)) && (
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          {value && <p className="text-[13px] leading-7 text-muted">{value}</p>}
          {controls && due}
        </div>
      )}
      {waitingTitles.length > 0 && (
        <p className="text-[13px] leading-7 text-muted [overflow-wrap:anywhere]">
          {tPlanning('waitingOn', { titles: waitingTitles.join(tCommon('listSeparator')) })}
        </p>
      )}
      {value && task.targetAmount !== null && (
        <div className="flex h-7 items-center">
          <ProgressBar value={task.shown.total ?? 0} max={task.targetAmount} valueText={value} />
        </div>
      )}
      {/* 編集 (0063) is at the right end on every task: fixing a name, a goal or
          a wrong entry is the same place. */}
      {!controls && (
        <div className="flex min-h-11 items-center gap-3">
          {due}
          {editLink}
        </div>
      )}

      {/* My Google file: when it was last read, or that it can't be read. */}
      {mine && source && (
        <div className="flex flex-wrap items-center gap-x-3">
          <p className={`font-meta text-xs leading-7 ${source.state === 'ok' ? 'text-status-active' : 'text-accent-text'}`}>
            {source.state === 'ok'
              ? lastChecked
                ? tGoogle('updated', { when: formatTimeAgo(lastChecked, locale, now) })
                : tGoogle('notYet')
              : `${tGoogle('fileName', { name: source.label ?? tGoogle(`kind.${source.kind}`) })} · ${tGoogle('lost')}`}
          </p>
          {source.state !== 'ok' && (
            <Link href={linkHref} className={smallButtonClass}>
              {tGoogle('relink')}
            </Link>
          )}
        </div>
      )}
      {/* Still 0 slides after a count: say when a template's slides count. */}
      {mine && source?.state === 'ok' && showsSlideRule(source.kind, Boolean(lastChecked), task.shown.total) && (
        <p className="pb-1 text-[13px] leading-6 text-muted">{tGoogle('slideTemplateHint')}</p>
      )}
      {mine && source?.state === 'ok' && (
        <div className="pb-2">
          <OpenSourceButton kind={source.kind} fileId={source.file_id} label={source.label} changeHref={linkHref} small />
        </div>
      )}
      {!mine && source?.kind === 'doc_section' && (
        <>
          <p className="font-meta text-xs leading-7 text-muted">{tGoogle('teammateLinked')}</p>
          <div className="pb-2">
            <OpenSourceButton kind="doc_section" fileId={source.file_id} label={source.label} small />
          </div>
        </>
      )}

      {controls && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pb-2.5 lg:items-start lg:gap-x-2.5 lg:gap-y-0">
          {canWrite && (
            <Link href={`${boardPath}/tasks/${task.id}/write`} className={primaryButtonClass}>
              <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M14 6l4 4" /></svg>
              {t('keepWriting')}
            </Link>
          )}
          {canLog && task.metric !== 'status' && (
            <>
              {/* Writing in the app first: it counts itself, nothing to log by hand. */}
              {task.metric === 'characters' && (task.shown.total ?? 0) === 0 && <WriteInAppButton classId={classId} taskId={task.id} />}
              <TaskLog classId={classId} taskId={task.id} userId={userId} title={task.title} metric={task.metric} unit={task.unit} />
              <Link href={linkHref} className={`${smallButtonClass} lg:my-1.5`}>
                {tGoogle(task.metric === 'characters' ? 'makeOrLinkDoc' : 'makeOrLinkFile')}
              </Link>
            </>
          )}
          {/* While the task is flagged, 「解決した」 stays in sight. Otherwise the
              two rarely used controls share one fold (2026-11-16). */}
          {canResolve && <StuckControl classId={classId} taskId={task.id} note={stuckNote} />}
          {canClaim && <ClaimButton classId={classId} taskId={task.id} />}
          {hasMore ? (
            // On a phone 編集 lies over the right end of the fold's line, so what
            // opens below has the whole width.
            <div className="relative w-full lg:contents">
              <details className="lg:min-w-0 lg:flex-[1_1_15rem]">
                <summary className={`${smallButtonClass} cursor-pointer list-none lg:my-1.5 [&::-webkit-details-marker]:hidden`}>
                  <SmallArrow />
                  {t('more')}
                </summary>
                <div className="flex flex-col border-l-2 border-border pl-3">
                  {stuckNote === null && <StuckControl classId={classId} taskId={task.id} note={null} />}
                  {task.inputMode === 'manual' && <HandOverControl classId={classId} taskId={task.id} title={task.title} teammates={teammates} />}
                </div>
              </details>
              {editLink}
            </div>
          ) : (
            editLink
          )}
        </div>
      )}
    </li>
  )
}
