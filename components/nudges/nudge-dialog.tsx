'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { primaryButtonClass } from '@/components/buttons'
import { NudgeFields } from './nudge-form'

// Who the dialog is for. A new object each time a name is pressed, so pressing
// the same name again opens it again, with an empty message.
export type NudgeTarget = { id: string; name: string; opened: number }

export function nudgeTarget(id: string, name: string, before: NudgeTarget | null): NudgeTarget {
  return { id, name, opened: (before?.opened ?? 0) + 1 }
}

// 声をかける from a teammate's name (2026-12-24): チームのいま on Home and the
// board, and チームのようす. The same form and server action as on the board,
// so the limit (0011) and the push (0018) are the same.
export function NudgeDialog({ podId, me, target }: { podId: string; me: string; target: NudgeTarget | null }) {
  const t = useTranslations('nudges')
  const id = useId()
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (target && !ref.current?.open) ref.current?.showModal()
  }, [target])

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      className="quick-sheet m-auto w-[min(440px,calc(100vw-32px))] rounded-[24px] bg-surface p-6 text-ink backdrop:bg-black/40"
      // A click on the backdrop (the dialog itself, outside its content) closes it.
      onClick={(e) => {
        if (e.target === e.currentTarget) ref.current?.close()
      }}
    >
      {target && (
        <DialogBody
          key={target.opened}
          titleId={`${id}-title`}
          podId={podId}
          me={me}
          target={target}
          close={() => ref.current?.close()}
          title={t('dialogTitle', { name: target.name })}
        />
      )}
    </dialog>
  )
}

function DialogBody({
  titleId,
  title,
  podId,
  me,
  target,
  close,
}: {
  titleId: string
  title: string
  podId: string
  me: string
  target: NudgeTarget
  close: () => void
}) {
  const t = useTranslations('nudges')
  const [sent, setSent] = useState(false)
  const closeRef = useRef<HTMLButtonElement>(null)

  // The form (and the focused button in it) is gone once the message is sent.
  useEffect(() => {
    if (sent) closeRef.current?.focus()
  }, [sent])

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 id={titleId} className="font-heading text-xl leading-8 font-bold [overflow-wrap:anywhere]">
          {title}
        </h2>
        {!sent && <p className="text-sm leading-6 text-muted">{t('dialogHint')}</p>}
      </div>
      <p role="status" className={sent ? 'text-[15px] leading-7 text-ink' : 'sr-only'}>
        {sent ? t('sent') : ''}
      </p>
      {sent ? (
        <button ref={closeRef} type="button" className={`${primaryButtonClass} self-start`} onClick={close}>
          {t('close')}
        </button>
      ) : (
        <NudgeFields podId={podId} fromUserId={me} toUserId={target.id} large onSent={() => setSent(true)} onCancel={close} />
      )}
    </div>
  )
}
