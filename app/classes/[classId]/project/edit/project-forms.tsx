'use client'

import { useId, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { ErrorKey } from '@/lib/errors'
import { DAY_RANGE } from '@/lib/date'
import { trySend } from '@/lib/try-send'
import { FieldError, FormError, describedField, useFocusFirstInvalid } from '@/components/form-errors'
import { primaryButtonClass } from '@/components/buttons'
import { ConfirmDelete } from '@/components/confirm-delete'
import { OpenedFields } from '@/components/opened-fields'
import { controlClass } from '../create-project-form'
import { deleteProject, updateProject } from '../edit-actions'

type Field = 'title' | 'deadline' | 'checkin_every'
const FIELD_FOR_ERROR: Partial<Record<ErrorKey, Field>> = {
  titleRequired: 'title',
  titleTooLong: 'title',
  deadlineInPast: 'deadline',
  deadlineInvalid: 'deadline',
  checkinEveryInvalid: 'checkin_every',
}

// The project's name, deadline and check-in rhythm (0063). Only what was
// changed here is saved: a teammate may have the page open too.
export function EditProjectForm({
  classId,
  project,
}: {
  classId: string
  project: { id: string; title: string; deadline: string | null; checkinEvery: number }
}) {
  const t = useTranslations('project')
  const tEdit = useTranslations('projectEdit')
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
      const result = await trySend(updateProject(classId, project.id, formData))
      if (result.error) {
        setError(result.error)
        return
      }
      router.push(`/classes/${classId}/project`)
    })
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} noValidate className="rule-card flex flex-col gap-5 px-5 py-5">
      <OpenedFields values={{ title: project.title, deadline: project.deadline ?? '', checkin_every: String(project.checkinEvery) }} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-title`} className="text-sm font-semibold text-ink">
          {t('titleLabel')}
        </label>
        <input
          id={`${id}-title`}
          name="title"
          type="text"
          maxLength={120}
          defaultValue={project.title}
          className={controlClass}
          {...describedField(fieldError('title'), `${id}-title-error`)}
        />
        <FieldError id={`${id}-title-error`} error={fieldError('title')} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-deadline`} className="text-sm font-semibold text-ink">
          {t('deadlineLabel')}
        </label>
        <input
          id={`${id}-deadline`}
          name="deadline"
          type="date"
          max={DAY_RANGE.max}
          defaultValue={project.deadline ?? ''}
          className={controlClass}
          {...describedField(fieldError('deadline'), `${id}-deadline-error`, `${id}-deadline-hint`)}
        />
        <p id={`${id}-deadline-hint`} className="text-[13px] leading-6 text-muted">
          {tEdit('deadlineHint')}
        </p>
        <FieldError id={`${id}-deadline-error`} error={fieldError('deadline')} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-every`} className="text-sm font-semibold text-ink">
          {t('checkinLabel')}
        </label>
        <div className="flex items-center gap-2.5">
          <input
            id={`${id}-every`}
            name="checkin_every"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            defaultValue={project.checkinEvery}
            className={`${controlClass} max-w-24`}
            {...describedField(fieldError('checkin_every'), `${id}-every-error`, `${id}-every-hint`)}
          />
          <span className="shrink-0 text-[15px] text-ink">{t('checkinSuffix')}</span>
        </div>
        <p id={`${id}-every-hint`} className="text-[13px] leading-6 text-muted">
          {tEdit('everyHint')}
        </p>
        <FieldError id={`${id}-every-error`} error={fieldError('checkin_every')} />
      </div>
      <button type="submit" disabled={isPending} className={`${primaryButtonClass} w-full`}>
        {isPending ? tCommon('working') : tEdit('save')}
      </button>
      <FormError error={errorField ? null : error} />
    </form>
  )
}

export function DeleteProject({ classId, projectId, title }: { classId: string; projectId: string; title: string }) {
  const t = useTranslations('projectEdit.delete')
  const router = useRouter()
  return (
    <ConfirmDelete
      small
      label={t('open')}
      title={t('title', { title })}
      body={t('body')}
      confirm={t('confirm')}
      onDelete={() => deleteProject(classId, projectId)}
      onDone={() => router.replace(`/classes/${classId}/project`)}
    />
  )
}
