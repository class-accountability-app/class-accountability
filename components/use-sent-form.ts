'use client'

import { useActionState, useState, useTransition } from 'react'
import type { ActionResult } from '@/lib/errors'
import { trySend } from '@/lib/try-send'

// A form with nothing but a button that also works before the page's
// JavaScript has arrived (a QR code opened on a slow phone): until then
// `action` is a plain form post. Once the page is ready, `onSubmit` sends the
// same thing through trySend(), so a lost connection is said under the button.
export function useSentForm(action: (previous: ActionResult, data: FormData) => Promise<ActionResult>) {
  const [posted, formAction, isPosting] = useActionState<ActionResult, FormData>(action, { error: null })
  const [sent, setSent] = useState<ActionResult | null>(null)
  const [isSending, startTransition] = useTransition()

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    startTransition(async () => {
      setSent(await trySend(action({ error: null }, data)))
    })
  }

  return { form: { action: formAction, onSubmit }, error: (sent ?? posted).error, isPending: isPosting || isSending }
}
