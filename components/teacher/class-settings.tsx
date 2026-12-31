'use client'

import { useId, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { ErrorKey } from '@/lib/errors'
import { CLASS_FIELDS, checkClassDetails, type ClassDetails, type ClassField } from '@/lib/class-details'
import { trySend } from '@/lib/try-send'
import { FieldError, FormError, describedField, useFocusFirstInvalid } from '@/components/form-errors'
import { primaryButtonClass, secondaryButtonClass } from '@/components/buttons'
import { ConfirmDelete } from '@/components/confirm-delete'
import { useTeacherActions } from '@/components/teacher/teacher-actions'

const control = 'h-12 w-full rounded-lg border border-outline bg-surface px-3 text-base text-ink'
const summary =
  'flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-[15px] font-semibold text-ink [&::-webkit-details-marker]:hidden'

type Student = { id: string; name: string }

function FoldArrow() {
  return (
    <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 transition-transform group-open:rotate-90">
      <path d="M9 6l6 6-6 6" />
    </svg>
  )
}

// クラスの設定 (0064), for the class's organizer: correct its details, take a
// student out, close or reopen it, and delete it while it has no students.
export function ClassSettings({
  classId,
  details,
  students,
  closed,
  canDelete = true,
}: {
  classId: string
  details: ClassDetails
  students: Student[]
  closed: boolean
  /** The public demo has no list of classes to go back to. */
  canDelete?: boolean
}) {
  const t = useTranslations('classSettings')
  const { deleteClass, setClassClosed, refresh } = useTeacherActions()
  const router = useRouter()
  const id = useId()
  return (
    <section id="class-settings" aria-labelledby={`${id}-heading`} className="flex w-full scroll-mt-4 flex-col gap-4">
      <h2 id={`${id}-heading`} className="font-heading text-xl font-bold text-ink">
        {t('heading')}
      </h2>
      <div className="rule-card flex flex-col gap-2 px-5 py-4">
        <details className="group">
          <summary className={summary}>
            {t('details.open')}
            <FoldArrow />
          </summary>
          <DetailsForm classId={classId} details={details} />
        </details>
        {students.length > 0 && (
          <details className="group border-t border-dashed border-border pt-2">
            <summary className={summary}>
              {t('remove.open')}
              <FoldArrow />
            </summary>
            <RemoveStudent classId={classId} students={students} closed={closed} />
          </details>
        )}
      </div>

      <div className="flex flex-col gap-1">
        {closed ? (
          <ReopenClass classId={classId} />
        ) : (
          <>
            <ConfirmDelete
              label={t('close.open')}
              title={t('close.title', { name: details.name })}
              body={t('close.body')}
              confirm={t('close.confirm')}
              onDelete={() => setClassClosed(classId, true)}
              onDone={refresh}
            />
            <p className="text-[13px] leading-6 text-muted">{t('close.hint')}</p>
          </>
        )}
      </div>

      {canDelete && students.length === 0 && (
        <ConfirmDelete
          label={t('delete.open')}
          title={t('delete.title', { name: details.name })}
          body={t('delete.body')}
          confirm={t('delete.confirm')}
          onDelete={() => deleteClass(classId)}
          onDone={() => router.replace('/classes')}
        />
      )}
    </section>
  )
}

function DetailsForm({ classId, details }: { classId: string; details: ClassDetails }) {
  const t = useTranslations('classSettings.details')
  const tForm = useTranslations('classForm')
  const tCommon = useTranslations('common')
  const { updateClass, refresh } = useTeacherActions()
  const id = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const [isPending, startTransition] = useTransition()
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<ClassField, ErrorKey>>>({})
  const [error, setError] = useState<ErrorKey | null>(null)
  const [saved, setSaved] = useState(false)
  useFocusFirstInvalid(formRef, fieldErrors)

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    setSaved(false)
    const formData = new FormData(e.currentTarget)
    const { errors } = checkClassDetails(Object.fromEntries(formData))
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) return
    startTransition(async () => {
      const result = await trySend(updateClass(classId, formData))
      if (result.error) {
        setError(result.error)
        return
      }
      setSaved(true)
      refresh()
    })
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} onChange={() => setSaved(false)} noValidate className="flex flex-col gap-4 pt-2 pb-3">
      {CLASS_FIELDS.map((field) => (
        <div key={field} className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-${field}`} className="text-sm font-semibold text-ink">
            {tForm(`${field}Label`)}
          </label>
          <input
            id={`${id}-${field}`}
            name={field}
            type="text"
            defaultValue={details[field]}
            className={control}
            {...describedField(fieldErrors[field], `${id}-${field}-error`)}
          />
          <FieldError id={`${id}-${field}-error`} error={fieldErrors[field]} />
        </div>
      ))}
      <button type="submit" disabled={isPending} className={`${primaryButtonClass} self-start`}>
        {isPending ? tCommon('working') : t('save')}
      </button>
      <FormError error={error} />
      {saved && (
        <p role="status" className="text-[13px] text-status-active">
          {t('saved')}
        </p>
      )}
    </form>
  )
}

function RemoveStudent({ classId, students, closed }: { classId: string; students: Student[]; closed: boolean }) {
  const t = useTranslations('classSettings.remove')
  const { removeStudent, refresh } = useTeacherActions()
  const id = useId()
  const [picked, setPicked] = useState('')
  const [removed, setRemoved] = useState<string | null>(null)
  const student = students.find((s) => s.id === picked)

  return (
    <div className="flex flex-col gap-2 pt-2 pb-3">
      <label htmlFor={id} className="text-sm font-semibold text-ink">
        {t('label')}
      </label>
      <select
        id={id}
        value={student ? picked : ''}
        onChange={(e) => {
          setPicked(e.target.value)
          setRemoved(null)
        }}
        className={control}
      >
        <option value="">{t('choose')}</option>
        {students.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      {student && (
        <ConfirmDelete
          key={student.id}
          label={t('ask', { name: student.name })}
          title={t('title', { name: student.name })}
          body={t('body')}
          confirm={t('confirm')}
          onDelete={() => removeStudent(classId, student.id)}
          onDone={() => {
            setRemoved(student.name)
            setPicked('')
            refresh()
          }}
        />
      )}
      {removed && (
        <p role="status" className="text-[13px] leading-6 text-status-active">
          {t('done', { name: removed })}
        </p>
      )}
      {/* They still know the code; a closed class takes nobody anyway. */}
      {removed && !closed && (
        <a href="#invite" className="inline-flex min-h-11 items-center self-start text-sm font-semibold text-accent-text underline underline-offset-4">
          {t('renewLink')}
        </a>
      )}
    </div>
  )
}

function ReopenClass({ classId }: { classId: string }) {
  const t = useTranslations('classSettings.reopen')
  const tCommon = useTranslations('common')
  const { setClassClosed, refresh } = useTeacherActions()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)
  return (
    <>
      <button
        type="button"
        disabled={isPending}
        className={`${secondaryButtonClass} self-start`}
        onClick={() =>
          startTransition(async () => {
            setError(null)
            const result = await trySend(setClassClosed(classId, false))
            if (result.error) setError(result.error)
            else refresh()
          })
        }
      >
        {isPending ? tCommon('working') : t('button')}
      </button>
      <p className="text-[13px] leading-6 text-muted">{t('hint')}</p>
      <FormError error={error} />
    </>
  )
}
