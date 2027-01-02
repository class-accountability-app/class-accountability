'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { ActionResult, ErrorKey } from '@/lib/errors'
import { trySend } from '@/lib/try-send'
import { FormError } from '@/components/form-errors'
import { secondaryButtonClass, wrappingButtonClass } from '@/components/buttons'
import { copyProject, reopenProject } from '../../actions'

// Start a new project with this one's tasks (no owners, no dates, not done).
// `goingOn` is how many projects the team has now: the server stops when a
// teammate has started one in the meantime (0078).
export function CopyProjectButton({ classId, projectId, goingOn }: { classId: string; projectId: string; goingOn: number }) {
  return <GoOnButton classId={classId} action={() => copyProject(classId, projectId, goingOn)} words="copy" />
}

// Take the finish back (0075): everything as it was, for the whole team.
// No question first, because finishing it again is as easy.
export function ReopenProjectButton({ classId, projectId }: { classId: string; projectId: string }) {
  return <GoOnButton classId={classId} action={() => reopenProject(classId, projectId)} words="reopen" />
}

// A sentence and its button; then the board.
function GoOnButton({
  classId,
  action,
  words,
}: {
  classId: string
  action: () => Promise<ActionResult>
  words: 'copy' | 'reopen'
}) {
  const t = useTranslations('wrapUp')
  const tCommon = useTranslations('common')
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[13px] leading-6 text-muted">{t(`${words}Hint`)}</p>
      <button
        type="button"
        disabled={isPending}
        className={`${secondaryButtonClass} ${wrappingButtonClass} w-full`}
        onClick={() =>
          startTransition(async () => {
            setError(null)
            const result = await trySend(action())
            if (result.error) {
              setError(result.error)
              return
            }
            router.push(`/classes/${classId}/project`)
          })
        }
      >
        {isPending ? tCommon('working') : t(words)}
      </button>
      <FormError error={error} />
    </div>
  )
}
