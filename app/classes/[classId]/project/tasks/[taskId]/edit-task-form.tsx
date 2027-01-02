'use client'

import { useId, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { ErrorKey } from '@/lib/errors'
import { DAY_RANGE } from '@/lib/date'
import type { TaskMetric } from '@/lib/tasks'
import { trySend } from '@/lib/try-send'
import { FieldError, FormError, describedField, useFocusFirstInvalid } from '@/components/form-errors'
import { primaryButtonClass } from '@/components/buttons'
import { ConfirmDelete } from '@/components/confirm-delete'
import { OpenedFields } from '@/components/opened-fields'
import { controlClass } from '../../create-project-form'
import { deleteTask, updateTask } from '../../edit-actions'

type Field = 'title' | 'unit' | 'target_amount' | 'due'
const FIELD_FOR_ERROR: Partial<Record<ErrorKey, Field>> = {
  titleRequired: 'title',
  titleTooLong: 'title',
  unitRequired: 'unit',
  unitTooLong: 'unit',
  targetAmountPositive: 'target_amount',
  dueInvalid: 'due',
}

// A task's name, unit, goal and due day (0063). Any team member may change
// them, as any may add a task, also two at once: only what was changed here
// is saved.
export function EditTaskForm({
  classId,
  task,
}: {
  classId: string
  task: { id: string; title: string; metric: TaskMetric; unit: string | null; targetAmount: number | null; due: string | null }
}) {
  const t = useTranslations('project.newTask')
  const tEdit = useTranslations('taskEdit')
  const tCommon = useTranslations('common')
  const router = useRouter()
  const id = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)
  useFocusFirstInvalid(formRef, error)

  const errorField = error ? FIELD_FOR_ERROR[error] : undefined
  const fieldError = (field: Field) => (errorField === field ? error : null)

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    const formData = new FormData(e.currentTarget)
    startTransition(async () => {
      const result = await trySend(updateTask(classId, task.id, formData))
      if (result.error) {
        setError(result.error)
        return
      }
      router.push(`/classes/${classId}/project`)
    })
  }

  const field = (name: Field, label: string, input: React.ReactNode, hint?: string) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`${id}-${name}`} className="text-sm font-semibold text-ink">
        {label}
      </label>
      {input}
      {hint && (
        <p id={`${id}-${name}-hint`} className="text-[13px] leading-6 text-muted">
          {hint}
        </p>
      )}
      <FieldError id={`${id}-${name}-error`} error={fieldError(name)} />
    </div>
  )
  const control = (name: Field, hint = false) => ({
    id: `${id}-${name}`,
    name,
    className: controlClass,
    ...describedField(fieldError(name), `${id}-${name}-error`, hint ? `${id}-${name}-hint` : undefined),
  })

  return (
    <form ref={formRef} onSubmit={handleSubmit} noValidate className="rule-card flex flex-col gap-5 px-5 py-5">
      <OpenedFields
        values={{ title: task.title, unit: task.unit ?? '', target_amount: String(task.targetAmount ?? ''), due: task.due ?? '' }}
      />
      {field('title', t('name'), <input type="text" maxLength={120} defaultValue={task.title} {...control('title')} />)}
      {task.metric === 'count' &&
        field('unit', t('unit'), <input type="text" maxLength={20} defaultValue={task.unit ?? ''} placeholder={t('unitPlaceholder')} {...control('unit')} />)}
      {task.metric !== 'status' &&
        field(
          'target_amount',
          t('goal'),
          <input type="text" inputMode="numeric" autoComplete="off" defaultValue={task.targetAmount ?? ''} {...control('target_amount', true)} />,
          tEdit('goalHint')
        )}
      {field('due', t('due'), <input type="date" max={DAY_RANGE.max} defaultValue={task.due ?? ''} {...control('due')} />)}
      <button type="submit" disabled={isPending} className={`${primaryButtonClass} w-full`}>
        {isPending ? tCommon('working') : tEdit('save')}
      </button>
      <FormError error={errorField ? null : error} />
    </form>
  )
}

export function DeleteTask({ classId, taskId, title, body }: { classId: string; taskId: string; title: string; body: string }) {
  const t = useTranslations('taskEdit.delete')
  const router = useRouter()
  return (
    <ConfirmDelete
      small
      label={t('open')}
      title={t('title', { title })}
      body={body}
      confirm={t('confirm')}
      onDelete={() => deleteTask(classId, taskId)}
      onDone={() => router.replace(`/classes/${classId}/project`)}
    />
  )
}
