'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type { ErrorKey } from '@/lib/errors'
import { trySend } from '@/lib/try-send'
import { FormError } from '@/components/form-errors'
import { secondaryButtonClass, wrappingButtonClass } from '@/components/buttons'
import { copyProject, reopenProject } from '../../actions'

// Start a new project with this one's tasks (no owners, no dates, not done).
export function CopyProjectButton({ classId, projectId }: { classId: string; projectId: string }) {
  return <GoOnButton classId={classId} projectId={projectId} action={copyProject} words="copy" />
}

// Take the finish back (0075): everything as it was, for the whole team.
// No question first, because finishing it again is as easy.
export function ReopenProjectButton({ classId, projectId }: { classId: string; projectId: string }) {
  return <GoOnButton classId={classId} projectId={projectId} action={reopenProject} words="reopen" />
}

// A sentence and its button; then the board.
function GoOnButton({
  classId,
  projectId,
  action,
  words,
}: {
  classId: string
  projectId: string
  action: typeof copyProject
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
            const result = await trySend(action(classId, projectId))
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
