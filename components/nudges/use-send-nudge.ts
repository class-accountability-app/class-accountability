'use client'

import { useState, useTransition } from 'react'
import type { ErrorKey } from '@/lib/errors'
import { trySend } from '@/lib/try-send'
import { sendNudge } from '@/app/classes/[classId]/project/nudge-actions'
import { useRequestId } from '@/components/use-request-id'
import { useAddNudge } from './nudge-list'

// Sending a nudge, for the pop-up (nudge-dialog.tsx).
export function useSendNudge({
  podId,
  fromUserId,
  toUserId,
  onSent,
}: {
  podId: string
  fromUserId: string
  toUserId: string
  onSent: () => void
}) {
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)
  const addNudge = useAddNudge()
  const request = useRequestId()

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    const formData = new FormData(e.currentTarget)
    const content = formData.get('content')?.toString().trim() ?? ''

    if (!content) {
      setError('nudgeEmpty')
      return
    }
    if (content.length > 280) {
      setError('tooLong')
      return
    }

    formData.set('id', request.idFor([podId, toUserId, content]))
    startTransition(async () => {
      // Shown in the list right away; replaced by the saved row when the
      // page's data refreshes, or removed again if sending fails.
      addNudge({
        id: `pending-${Date.now()}`,
        from_user_id: fromUserId,
        to_user_id: toUserId,
        content,
        created_at: new Date().toISOString(),
      })
      const result = await trySend(sendNudge(podId, toUserId, formData))
      if (result.error) {
        setError(result.error)
        return
      }
      request.saved()
      onSent()
    })
  }

  return { isPending, error, handleSubmit }
}
