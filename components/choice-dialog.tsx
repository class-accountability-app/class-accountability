'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { closeDialog, openDialog } from '@/lib/dialog'

// A modal <dialog> that asks for a choice (Prompt 12: the editor's conflict
// and unsaved-draft questions, the sign-out warning). showModal makes the
// page behind it inert and keeps focus inside. Without onCancel, Escape does
// nothing: closing would leave the text undecided. With it, Escape means
// cancel.
export function ChoiceDialog({
  open,
  labelledBy,
  onCancel,
  onClosed,
  children,
}: {
  open: boolean
  labelledBy: string
  onCancel?: () => void
  // It has faded out, and the focus is back where it was.
  onClosed?: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  // What was asked last stays in the box until it has faded out.
  const [shown, setShown] = useState<ReactNode>(null)
  if (open && shown !== children) setShown(children)
  useEffect(() => {
    if (open) openDialog(ref.current)
    else closeDialog(ref.current)
  }, [open])
  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      onCancel={(e) => {
        e.preventDefault()
        onCancel?.()
      }}
      onClose={() => {
        setShown(null)
        onClosed?.()
      }}
      className="pop-up m-auto w-[calc(100%-2rem)] max-w-md rounded-lg bg-surface p-5 text-ink shadow-[inset_0_0_0_1px_var(--border)] backdrop:bg-ink/40"
    >
      {open ? children : shown}
    </dialog>
  )
}
