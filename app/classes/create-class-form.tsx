'use client'

import { useId, useRef, useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import type { ErrorKey } from '@/lib/errors'
import { FieldError, FormError, describedField, useFocusFirstInvalid } from '@/components/form-errors'
import { primaryButtonClass } from '@/components/buttons'
import { useRequestId } from '@/components/use-request-id'
import { CLASS_PLAN_PRICE_YEN, exampleTerm } from '@/lib/class-plan'
import { tokyoToday } from '@/lib/date'
import { checkClassDetails, type ClassField as Field } from '@/lib/class-details'
import { trySend } from '@/lib/try-send'
import { createClass } from './actions'

const inputClass =
  'h-12 w-full rounded-lg border border-outline bg-surface px-3.5 text-base text-ink'

export function CreateClassForm() {
  const t = useTranslations('classForm')
  const tCommon = useTranslations('common')
  const id = useId()
  const term = exampleTerm(tokyoToday())
  const formRef = useRef<HTMLFormElement>(null)
  const [isPending, startTransition] = useTransition()
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, ErrorKey>>>({})
  const [formError, setFormError] = useState<ErrorKey | null>(null)
  const request = useRequestId()
  useFocusFirstInvalid(formRef, fieldErrors)

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setFormError(null)
    const formData = new FormData(e.currentTarget)

    const { errors } = checkClassDetails(Object.fromEntries(formData))
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) return

    formData.set('id', request.idFor([...formData.entries()]))
    startTransition(async () => {
      const { error } = await trySend(createClass(formData))
      if (error) {
        setFormError(error)
        return
      }
      request.saved()
      formRef.current?.reset()
    })
  }

  function field(name: Field, label: string, placeholder?: string) {
    const inputId = `${id}-${name}`
    const errorId = `${inputId}-error`
    return (
      <div className="flex flex-col gap-1.5">
        <label htmlFor={inputId} className="text-sm font-semibold text-ink">
          {label}
        </label>
        <input
          id={inputId}
          type="text"
          name={name}
          placeholder={placeholder}
          className={inputClass}
          {...describedField(fieldErrors[name], errorId)}
        />
        <FieldError id={errorId} error={fieldErrors[name]} />
      </div>
    )
  }

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      noValidate
      className="flex w-full flex-col gap-3 max-md:max-w-sm"
    >
      <div className="grid gap-3 md:grid-cols-3">
        {field('name', t('nameLabel'), t('namePlaceholder'))}
        {field('university', t('universityLabel'))}
        {field('term', t('termLabel'), t(term.season === 'spring' ? 'termSpring' : 'termFall', { year: term.year }))}
      </div>
      <button
        type="submit"
        disabled={isPending}
        className={`${primaryButtonClass} w-full md:w-auto md:self-start`}
      >
        {isPending ? tCommon('creating') : t('submit')}
      </button>
      <FormError error={formError} />
      <p className="text-[13px] leading-6 text-muted">{t('planNote', { price: CLASS_PLAN_PRICE_YEN })}</p>
    </form>
  )
}
