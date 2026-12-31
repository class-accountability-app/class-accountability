'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { primaryButtonClass } from '@/components/buttons'
import { FieldError, describedField, useFocusFirstInvalid } from '@/components/form-errors'
import { useKeyboardPlacement } from '@/components/use-keyboard-placement'
import { closeDialog, openDialog } from '@/lib/dialog'
import { initialOf } from '@/lib/team-status'
import { useSendNudge } from './nudge-form'

// Who the popup is for. A new object each time a name is pressed, so pressing
// the same name again opens it again, with an empty message.
export type NudgeTarget = { id: string; name: string; opened: number }

export function nudgeTarget(id: string, name: string, before: NudgeTarget | null): NudgeTarget {
  return { id, name, opened: (before?.opened ?? 0) + 1 }
}

// Ready messages: one tap fills the box, so nobody has to type on a phone.
const QUICK = ['quickHow', 'quickStuck', 'quickHelp', 'quickThanks'] as const

// 声をかける from a teammate's name (2026-12-24): チームのいま on Home and the
// board, and チームのようす. The same server action as on the board, so the
// limit (0011) and the push (0018) are the same. On phones a card at the
// bottom of the screen that opens without the keyboard; once the message box
// is tapped it moves into the part the keyboard leaves visible, and keeps only
// what is needed for typing.
export function NudgeDialog({ podId, me, target }: { podId: string; me: string; target: NudgeTarget | null }) {
  const id = useId()
  const ref = useRef<HTMLDialogElement>(null)
  const place = useKeyboardPlacement(target !== null)

  useEffect(() => {
    const dialog = ref.current
    if (!target || !dialog) return
    openDialog(dialog)
    // With a mouse and a real keyboard, typing can start at once. On a touch
    // screen that would open the keyboard over the popup, so the title gets
    // the focus instead (and a screen reader says who this is for).
    const typing = window.matchMedia('(pointer: fine)').matches
    dialog.querySelector<HTMLElement>(typing ? 'textarea' : 'h2')?.focus()
  }, [target])

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      className="quick-sheet nudge-sheet mx-auto mt-auto mb-3 w-[min(440px,calc(100vw-24px))] overflow-y-auto overscroll-contain rounded-[24px] bg-surface p-5 text-ink backdrop:bg-black/40 sm:my-auto sm:p-6"
      style={place ? { marginTop: place.top, marginBottom: 'auto', maxHeight: place.maxHeight } : undefined}
      onCancel={(e) => {
        e.preventDefault()
        closeDialog(e.currentTarget)
      }}
      // A click on the backdrop (the dialog itself, outside its content) closes it.
      onClick={(e) => {
        if (e.target === e.currentTarget) closeDialog(e.currentTarget)
      }}
    >
      {target && (
        <DialogBody
          key={target.opened}
          titleId={`${id}-title`}
          podId={podId}
          me={me}
          target={target}
          typing={place !== null}
          close={() => closeDialog(ref.current)}
        />
      )}
    </dialog>
  )
}

function DialogBody({
  titleId,
  podId,
  me,
  target,
  typing,
  close,
}: {
  titleId: string
  podId: string
  me: string
  target: NudgeTarget
  // The on-screen keyboard is open: only the box and 送る are kept.
  typing: boolean
  close: () => void
}) {
  const t = useTranslations('nudges')
  const tCommon = useTranslations('common')
  const id = useId()
  const [message, setMessage] = useState('')
  const [sent, setSent] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const { isPending, error, handleSubmit } = useSendNudge({
    podId,
    fromUserId: me,
    toUserId: target.id,
    onSent: () => setSent(true),
  })
  // Only for what typing can fix: focus opens the keyboard on a phone, which
  // doesn't help with the daily limit (the error is announced either way).
  useFocusFirstInvalid(formRef, error === 'nudgeEmpty' || error === 'tooLong' ? error : null)
  const fieldId = `${id}-message`
  const errorId = `${fieldId}-error`

  // The form (and the focused button in it) is gone once the message is sent.
  useEffect(() => {
    if (sent) closeRef.current?.focus()
  }, [sent])

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface text-base font-bold shadow-[inset_0_0_0_1.5px_var(--ink)]"
        >
          {initialOf(target.name)}
        </span>
        <h2
          id={titleId}
          tabIndex={-1}
          className="min-w-0 flex-1 font-heading text-lg leading-7 font-bold outline-none [overflow-wrap:anywhere]"
        >
          {t('dialogTitle', { name: target.name })}
        </h2>
        <button
          type="button"
          aria-label={t('close')}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-surface-container"
          onClick={close}
        >
          <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>

      <p role="status" className={sent ? 'text-[15px] leading-7' : 'sr-only'}>
        {sent ? t('sent') : ''}
      </p>

      {sent ? (
        <button ref={closeRef} type="button" className={`${primaryButtonClass} w-full`} onClick={close}>
          {t('close')}
        </button>
      ) : (
        <form ref={formRef} onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          {!typing && (
            <ul aria-label={t('quickLabel')} className="flex flex-wrap gap-2">
              {QUICK.map((key) => {
                const text = t(key)
                const chosen = message === text
                return (
                  <li key={key}>
                    <button
                      type="button"
                      aria-pressed={chosen}
                      onClick={() => setMessage(text)}
                      className={`min-h-11 rounded-full px-4 py-2 text-left text-sm leading-6 ${
                        chosen
                          ? 'bg-tint-penna font-semibold shadow-[inset_0_0_0_2px_var(--ink)]'
                          : 'bg-surface-container hover:bg-surface-container-highest'
                      }`}
                    >
                      {text}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          <div className="flex flex-col gap-1.5">
            <label htmlFor={fieldId} className="text-sm leading-6 font-medium">
              {t('messageLabel')}
            </label>
            <textarea
              id={fieldId}
              name="content"
              maxLength={280}
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={t('dialogPlaceholder')}
              className="block w-full resize-none rounded-lg border border-outline bg-surface px-3 py-2 leading-6 placeholder:text-muted focus-visible:border-ink"
              {...describedField(error, errorId, `${id}-hint`)}
            />
            <FieldError id={errorId} error={error} />
          </div>
          <button type="submit" disabled={isPending} className={`${primaryButtonClass} w-full`}>
            {isPending ? tCommon('sending') : t('submit')}
          </button>
          <p id={`${id}-hint`} className={typing ? 'sr-only' : '-mt-1 text-[13px] leading-6 text-muted'}>
            {t('dialogHint')}
          </p>
        </form>
      )}
    </div>
  )
}
