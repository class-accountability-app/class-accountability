'use client'

import { useId, useState, useTransition } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import type { Locale } from '@/i18n/config'
import type { ErrorKey } from '@/lib/errors'
import { ANNOUNCEMENT_MAX } from '@/lib/organizer'
import { formatDateTime } from '@/lib/date'
import { trySend } from '@/lib/try-send'
import { FieldError, describedField } from '@/components/form-errors'
import { primaryButtonClass } from '@/components/buttons'
import { ConfirmDelete } from '@/components/confirm-delete'
import { Fold } from '@/components/fold'
import { useRequestId } from '@/components/use-request-id'
import { LinkedText } from '@/components/linked-text'
import { useTeacherActions } from '@/components/teacher/teacher-actions'

export type Announcement = { id: string; body: string; created_at: string }

// The rest go under one line.
const SHOWN = 3

// クラスへのお知らせ (0036): the organizer posts short messages that every
// student in the class sees on their board and the class page.
export function AnnouncementManager({ classId, announcements }: { classId: string; announcements: Announcement[] }) {
  const t = useTranslations('organizer')
  const tCommon = useTranslations('common')
  const locale = useLocale() as Locale
  const id = useId()
  const { deleteAnnouncement, postAnnouncement, refresh } = useTeacherActions()
  const [body, setBody] = useState('')
  const [error, setError] = useState<ErrorKey | null>(null)
  const [isPending, startTransition] = useTransition()
  const request = useRequestId()

  function run(action: () => Promise<{ error: ErrorKey | null }>, after?: () => void) {
    setError(null)
    startTransition(async () => {
      const result = await trySend(action())
      if (result.error) {
        setError(result.error)
        return
      }
      after?.()
      refresh()
    })
  }

  const row = (a: Announcement) => (
    <li key={a.id} className="flex flex-col gap-1 border-t border-dashed border-border py-2">
      <p className="font-meta text-xs text-muted">{formatDateTime(a.created_at, locale)}</p>
      <p className="text-[15px] leading-[1.7] whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">
        <LinkedText>{a.body}</LinkedText>
      </p>
      <ConfirmDelete
        label={t('announceDelete')}
        title={t('announceDeleteTitle')}
        body={t('announceDeleteBody')}
        confirm={t('announceDeleteYes')}
        onDelete={() => deleteAnnouncement(classId, a.id)}
        onDone={refresh}
      />
    </li>
  )

  return (
    <section aria-labelledby={`${id}-heading`} className="rule-card tint-rubble flex w-full flex-col gap-3 px-5 py-5">
      <h2 id={`${id}-heading`} className="font-heading text-xl font-bold text-ink">
        {t('announceHeading')}
      </h2>
      <label htmlFor={`${id}-body`} className="text-sm font-semibold text-ink">
        {t('announceLabel')}
      </label>
      <textarea
        id={`${id}-body`}
        value={body}
        maxLength={ANNOUNCEMENT_MAX}
        rows={3}
        onChange={(e) => setBody(e.target.value)}
        className="rounded-lg border border-outline bg-surface px-3 py-2 text-base text-ink"
        {...describedField(error, `${id}-error`, `${id}-hint`)}
      />
      <p id={`${id}-hint`} className="text-[13px] text-muted">
        {t('announceHint', { max: ANNOUNCEMENT_MAX })}
      </p>
      <FieldError id={`${id}-error`} error={error} />
      <button
        type="button"
        disabled={isPending || body.trim() === ''}
        className={`${primaryButtonClass} self-start`}
        onClick={() =>
          run(
            () => postAnnouncement(classId, body, request.idFor(body)),
            () => {
              request.saved()
              setBody('')
            }
          )
        }
      >
        {isPending ? tCommon('working') : t('announceSend')}
      </button>
      {announcements.length > 0 && <ul className="flex flex-col">{announcements.slice(0, SHOWN).map(row)}</ul>}
      {announcements.length > SHOWN && (
        <Fold label={t('olderAnnouncements', { count: announcements.length - SHOWN })}>
          <ul className="flex flex-col">{announcements.slice(SHOWN).map(row)}</ul>
        </Fold>
      )}
    </section>
  )
}
