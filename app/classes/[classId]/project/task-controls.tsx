'use client'

import { useId, useState, useSyncExternalStore, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { ErrorKey } from '@/lib/errors'
import { TASK_STATUSES, type TaskStatus } from '@/lib/tasks'
import { STUCK_NOTE_MAX } from '@/lib/stuck'
import { celebrateTaskDone } from '@/lib/celebrate'
import { FormError } from '@/components/form-errors'
import { focusHeading, useStepFocus } from '@/components/use-step-focus'
import { primaryButtonClass, secondaryButtonClass, smallButtonClass, wrappingButtonClass } from '@/components/buttons'
import { SmallArrow } from '@/components/small-arrow'
import { addTemplateTasks, claimTask, finishProject, handOverTask, setTaskStatus, setTaskStuck, shareOutTasks, takeBackTask, writeInApp } from './actions'
import { PROJECT_TEMPLATE_KEYS, type ProjectTemplateKey } from '@/lib/project-templates'
import { markFinishSeen } from '@/lib/finished-notice'
import { trySend } from '@/lib/try-send'
import { forgetHandOver, lastHandOver, rememberHandOver, subscribeHandOver, type HandedOver } from '@/lib/handed-over'

// The first line of one of my tasks: a round check that finishes it with one
// tap, its title, and its status. The select stays for 未着手 and 進行中 (native:
// one tap on a phone, and the keyboard works without extra code). Both ways of
// saying "done" stamp the check at once; the celebration follows when the
// server has saved it.
export function MyTaskHead({
  classId,
  userId,
  taskId,
  title,
  status,
}: {
  classId: string
  userId: string
  taskId: string
  title: string
  status: TaskStatus
}) {
  const t = useTranslations('project')
  const router = useRouter()
  const [value, setValue] = useState(status)
  // Only a finish made here stamps: opening the board must not replay it.
  const [stamp, setStamp] = useState(false)
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)

  // The board refreshed with another status (＋記録 reached the goal, a goal
  // moved, my other device): follow it.
  const [seen, setSeen] = useState(status)
  if (seen !== status) {
    setSeen(status)
    setValue(status)
  }

  function change(next: TaskStatus) {
    const previous = value
    setValue(next)
    setStamp(next === 'done')
    setError(null)
    startTransition(async () => {
      const result = await trySend(setTaskStatus(classId, taskId, next))
      if (result.error) {
        setValue(previous)
        setStamp(false)
        setError(result.error)
        return
      }
      if (next === 'done') celebrateTaskDone(title, { taskId, userId, byHand: true, team: result.team })
      router.refresh()
    })
  }

  const done = value === 'done'
  return (
    <div className="flex flex-col">
      {/* In a narrow card (two columns on a small laptop) the status drops to
          its own line, so the title keeps room for a few words. */}
      <div className="flex min-h-11 flex-wrap items-center gap-1">
        <div className="flex min-w-0 flex-[1_1_152px] items-center gap-1">
          <button
            type="button"
            aria-pressed={done}
            aria-label={t('markDone', { title })}
            disabled={isPending}
            onClick={() => change(done ? 'doing' : 'done')}
            className="group -ml-2.5 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
          >
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full ${
                done ? 'bg-ink text-white' : 'bg-surface text-ink shadow-[inset_0_0_0_2px_var(--ink)] group-hover:bg-surface-container'
              } ${done && stamp ? 'done-check' : ''}`}
            >
              {done && (
                <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
              )}
            </span>
          </button>
          <span className="min-w-0 flex-1 text-[15px] leading-7 font-semibold text-ink [overflow-wrap:anywhere]">{title}</span>
        </div>
        <label className="sr-only" htmlFor={`status-${taskId}`}>
          {t('statusLabel')}
        </label>
        <select
          id={`status-${taskId}`}
          value={value}
          disabled={isPending}
          onChange={(e) => change(e.target.value as TaskStatus)}
          className={`status-select is-${value} ml-auto h-11 shrink-0 px-3.5 text-base disabled:opacity-50`}
        >
          {TASK_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`status.${s}`)}
            </option>
          ))}
        </select>
      </div>
      <FormError error={error} />
    </div>
  )
}

// 担当する on a task nobody owns yet.
// 「Study Pods で書く」: turn one of my characters tasks into a document and
// open its editor.
export function WriteInAppButton({ classId, taskId }: { classId: string; taskId: string }) {
  const t = useTranslations('project')
  const tCommon = useTranslations('common')
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)

  return (
    <div className="flex flex-col items-start">
      <button
        type="button"
        disabled={isPending}
        className={`${secondaryButtonClass} ${wrappingButtonClass}`}
        onClick={() =>
          startTransition(async () => {
            setError(null)
            const result = await trySend(writeInApp(classId, taskId))
            if (result.error) {
              setError(result.error)
              return
            }
            router.push(`/classes/${classId}/project/tasks/${taskId}/write`)
          })
        }
      >
        <svg aria-hidden className="shrink-0" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M14 6l4 4" /></svg>
        {isPending ? tCommon('working') : t('writeInApp')}
      </button>
      <FormError error={error} />
    </div>
  )
}

export function ClaimButton({ classId, taskId }: { classId: string; taskId: string }) {
  const t = useTranslations('project')
  const tCommon = useTranslations('common')
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)

  return (
    <div className="flex flex-col items-start">
      <button
        type="button"
        disabled={isPending}
        className={secondaryButtonClass}
        onClick={() =>
          startTransition(async () => {
            setError(null)
            const result = await trySend(claimTask(classId, taskId))
            if (result.error) setError(result.error)
            router.refresh()
          })
        }
      >
        {isPending ? tCommon('working') : t('claim')}
      </button>
      <FormError error={error} />
    </div>
  )
}

// プロジェクトを完了する (0033): a small button first, then a confirm step that says
// what finishing means and what isn't done yet, so nobody ends the team's
// project by a stray tap. It can be reopened from its summary (0075).
export function FinishProjectButton({ classId, projectId, openTasks }: { classId: string; projectId: string; openTasks: number }) {
  const t = useTranslations('project.finish')
  const tOpen = useTranslations('project.deadlinePassed')
  const tCommon = useTranslations('common')
  const router = useRouter()
  const [asking, setAsking] = useState(false)
  const { openerRef, stepRef } = useStepFocus<HTMLParagraphElement>(asking)
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)

  if (!asking) {
    return (
      <button
        ref={openerRef}
        type="button"
        className={smallButtonClass}
        onClick={() => setAsking(true)}
      >
        {t('button')}
      </button>
    )
  }

  return (
    <div role="group" aria-labelledby={`finish-${projectId}`} className="rule-card flex flex-col px-5 py-5">
      <p ref={stepRef} id={`finish-${projectId}`} tabIndex={-1} className="font-heading text-[17px] leading-7 font-bold text-ink outline-none">
        {t('confirmTitle')}
      </p>
      {openTasks > 0 && <p className="text-sm leading-7 font-semibold text-ink">{tOpen('openTasks', { count: openTasks })}</p>}
      <p className="text-[13px] leading-7 text-muted">{t('confirmBody')}</p>
      <div className="flex flex-wrap gap-3.5 pt-3.5">
        <button
          type="button"
          disabled={isPending}
          className={primaryButtonClass}
          onClick={() =>
            startTransition(async () => {
              setError(null)
              const result = await trySend(finishProject(classId, projectId))
              if (result.error) {
                setError(result.error)
                return
              }
              markFinishSeen(projectId)
              // A different page comes next: start at its top (app/layout.tsx).
              focusHeading('main')
              router.refresh()
            })
          }
        >
          {isPending ? tCommon('working') : t('confirm')}
        </button>
        <button type="button" disabled={isPending} className={secondaryButtonClass} onClick={() => setAsking(false)}>
          {t('cancel')}
        </button>
      </div>
      <FormError error={error} />
    </div>
  )
}

// No tasks yet: pick a template and add its tasks (due dates counted back
// from the project's deadline).
export function TemplateTasksForm({ classId, projectId }: { classId: string; projectId: string }) {
  const t = useTranslations('project')
  const tTemplates = useTranslations('templates')
  const tCommon = useTranslations('common')
  const router = useRouter()
  const [template, setTemplate] = useState<ProjectTemplateKey>('presentation')
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)

  return (
    <div className="rule-card flex flex-col px-5 py-5">
      <label htmlFor={`template-${projectId}`} className="text-[15px] leading-7 font-semibold text-ink">
        {t('templateAddLabel')}
      </label>
      <p className="text-[13px] leading-7 text-muted">{t('templateHint')}</p>
      <div className="flex flex-wrap items-center gap-3.5 pt-1.5">
        <select
          id={`template-${projectId}`}
          value={template}
          onChange={(e) => setTemplate(e.target.value as ProjectTemplateKey)}
          className="h-11 min-w-0 flex-1 rounded-lg border border-outline bg-surface px-2.5 text-base text-ink"
        >
          {PROJECT_TEMPLATE_KEYS.map((key) => (
            <option key={key} value={key}>
              {tTemplates(key)}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={isPending}
          className={primaryButtonClass}
          onClick={() =>
            startTransition(async () => {
              setError(null)
              const result = await trySend(addTemplateTasks(classId, projectId, template))
              if (result.error) {
                setError(result.error)
                return
              }
              router.refresh()
            })
          }
        >
          {isPending ? tCommon('working') : t('templateAdd')}
        </button>
      </div>
      <FormError error={error} />
    </div>
  )
}

const NOBODY = 'nobody'

// 担当を変える on one of my tasks: folded away until wanted, then a teammate
// (or nobody) and one button. Nobody is chosen for you. Not offered on a task
// written in Study Pods. The task leaves this list at once; HandedOverNote has
// the way back.
export function HandOverControl({
  classId,
  taskId,
  title,
  teammates,
}: {
  classId: string
  taskId: string
  title: string
  teammates: { id: string; name: string }[]
}) {
  const t = useTranslations('project')
  const tCommon = useTranslations('common')
  const router = useRouter()
  const id = useId()
  const [to, setTo] = useState('')
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)

  function submit() {
    if (!to) {
      setError('handOverPick')
      return
    }
    startTransition(async () => {
      setError(null)
      const owner = to === NOBODY ? null : to
      const result = await trySend(handOverTask(classId, taskId, owner))
      if (result.error) setError(result.error)
      else {
        rememberHandOver({ taskId, title, to: owner, toName: teammates.find((m) => m.id === owner)?.name ?? '' })
        focusHeading('my-tasks-heading')
        // 取り消す comes up under that title, which may be far up by now.
        document.getElementById('my-tasks-heading')?.scrollIntoView({ block: 'nearest' })
      }
      router.refresh()
    })
  }

  return (
    <details className="pb-1">
      <summary className={`${smallButtonClass} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
        <SmallArrow />
        {t('handOver.open')}
      </summary>
      <div className="flex flex-col gap-2 pb-2">
        <label htmlFor={id} className="text-sm font-semibold text-ink">
          {t('handOver.to')}
        </label>
        <div className="flex flex-wrap gap-2">
          <select
            id={id}
            value={to}
            onChange={(e) => {
              setTo(e.target.value)
              setError(null)
            }}
            aria-describedby={`${id}-hint`}
            className="h-11 min-w-0 flex-1 truncate rounded-lg border border-outline bg-surface px-3 text-base text-ink"
          >
            <option value="" disabled>
              {t('handOver.pick')}
            </option>
            {teammates.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
            <option value={NOBODY}>{t('handOver.nobody')}</option>
          </select>
          <button type="button" disabled={isPending} className={`${secondaryButtonClass} h-11 px-4 text-sm`} onClick={submit}>
            {isPending ? tCommon('working') : t('handOver.submit')}
          </button>
        </div>
        <p id={`${id}-hint`} className="text-[13px] leading-6 text-muted">
          {t('handOver.hint')}
        </p>
        <FormError error={error} />
      </div>
    </details>
  )
}

// What I just handed over, over my own tasks, with 取り消す (0077). `owners`:
// who has each task now, so it goes away once the new owner passes it on.
export function HandedOverNote({ classId, owners }: { classId: string; owners: Record<string, string | null> }) {
  const t = useTranslations('project.handOver')
  const tCommon = useTranslations('common')
  const router = useRouter()
  const last = useSyncExternalStore(subscribeHandOver, lastHandOver, () => null)
  const [back, setBack] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)
  const shown = last && last.taskId in owners && owners[last.taskId] === last.to ? last : null

  function undo(task: HandedOver) {
    startTransition(async () => {
      setError(null)
      const result = task.to === null ? await trySend(claimTask(classId, task.taskId)) : await trySend(takeBackTask(classId, task.taskId))
      // Without loading the page again: the line would go, and why with it.
      if (result.error) {
        setError(result.error)
        return
      }
      forgetHandOver()
      setBack(task.title)
      focusHeading('my-tasks-heading')
      router.refresh()
    })
  }

  // The live region stays on the page, so a screen reader hears what is put in.
  return (
    <div role="status" className="empty:hidden">
      {shown ? (
        <div className="rule-card flex flex-wrap items-center justify-between gap-x-3 px-5 py-3">
          <p className="min-w-0 flex-[1_1_12rem] text-sm leading-7 text-ink [overflow-wrap:anywhere]">
            {shown.to === null ? t('doneNobody', { title: shown.title }) : t('done', { title: shown.title, name: shown.toName })}
          </p>
          <button type="button" disabled={isPending} className={smallButtonClass} onClick={() => undo(shown)}>
            {isPending ? tCommon('working') : t('undo')}
          </button>
          <FormError error={error} />
        </div>
      ) : (
        back && <p className="px-0.5 text-sm leading-7 text-status-active [overflow-wrap:anywhere]">{t('undone', { title: back })}</p>
      )}
    </div>
  )
}

// みんなに割りふる: on the card of tasks nobody has taken, when the team has
// more than one member. One tap, then a confirm, since it moves several tasks.
export function ShareOutButton({ classId, projectId, count }: { classId: string; projectId: string; count: number }) {
  const t = useTranslations('project')
  const tCommon = useTranslations('common')
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const { openerRef, stepRef } = useStepFocus<HTMLParagraphElement>(confirming)
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)

  if (!confirming) {
    return (
      <div className="pt-2">
        <button ref={openerRef} type="button" className={`${secondaryButtonClass} w-full`} onClick={() => setConfirming(true)}>
          {t('shareOut.open')}
        </button>
      </div>
    )
  }
  return (
    <div role="group" aria-label={t('shareOut.open')} className="flex flex-col gap-2 pt-2">
      <p ref={stepRef} tabIndex={-1} className="text-sm leading-7 text-ink outline-none">
        {t('shareOut.confirm', { count })}
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={isPending}
          className={primaryButtonClass}
          onClick={() =>
            startTransition(async () => {
              setError(null)
              const result = await trySend(shareOutTasks(classId, projectId))
              if (result.error) setError(result.error)
              else {
                // Nothing is left to hand out, so this card goes away.
                focusHeading('members-heading')
                setConfirming(false)
              }
              router.refresh()
            })
          }
        >
          {isPending ? tCommon('working') : t('shareOut.submit')}
        </button>
        <button type="button" disabled={isPending} className={secondaryButtonClass} onClick={() => setConfirming(false)}>
          {tCommon('cancel')}
        </button>
      </div>
      <FormError error={error} />
    </div>
  )
}

// 「困っています」 on one of my open tasks (0047): one line the team can read.
// While it is up, the note shows with 解決した; otherwise the form is folded away.
export function StuckControl({ classId, taskId, note }: { classId: string; taskId: string; note: string | null }) {
  const t = useTranslations('project.stuck')
  const router = useRouter()
  const id = useId()
  const [text, setText] = useState('')
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)

  const send = (value: string | null) =>
    startTransition(async () => {
      setError(null)
      const result = await trySend(setTaskStuck(classId, taskId, value))
      if (result.error) setError(result.error)
      else setText('')
      router.refresh()
    })

  if (note !== null) {
    return (
      <div className="flex flex-col gap-1 py-0.5">
        <button type="button" disabled={isPending} className={`${secondaryButtonClass} h-11 self-start px-4 text-sm`} onClick={() => send(null)}>
          {t('resolve')}
        </button>
        <FormError error={error} />
      </div>
    )
  }
  return (
    <details className="pb-1">
      <summary className={`${smallButtonClass} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>
        <SmallArrow />
        {t('open')}
      </summary>
      <div className="flex flex-col gap-2 pb-2">
        <label htmlFor={id} className="text-sm font-semibold text-ink">
          {t('label')}
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id={id}
            value={text}
            maxLength={STUCK_NOTE_MAX}
            placeholder={t('placeholder')}
            onChange={(e) => setText(e.target.value)}
            aria-describedby={`${id}-hint`}
            className="h-11 min-w-0 flex-1 rounded-lg border border-outline bg-surface px-3 text-base text-ink placeholder:text-muted"
          />
          <button type="button" disabled={isPending} className={`${secondaryButtonClass} h-11 px-4 text-sm`} onClick={() => send(text)}>
            {t('submit')}
          </button>
        </div>
        <p id={`${id}-hint`} className="text-[13px] leading-6 text-muted">
          {t('hint')}
        </p>
        <FormError error={error} />
      </div>
    </details>
  )
}
