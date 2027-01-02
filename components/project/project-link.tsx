'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { ErrorKey } from '@/lib/errors'
import { trySend } from '@/lib/try-send'
import { FormError } from '@/components/form-errors'
import { chooseProject } from '@/app/classes/[classId]/project/switch-actions'

// A link from a page about one of the team's projects (a meeting) to a page
// that shows whichever project the board is on: the check-in, the list of
// meetings, a new poll. `boardId` is that one (loadMyPodProject). When it is
// another project, the tap switches to this page's project first, as the
// board's switcher does (2027-01-02: the check-in before a meeting of one
// project opened the other project's).
export function ProjectLink({
  classId,
  projectId,
  boardId,
  href,
  className,
  children,
}: {
  classId: string
  projectId: string
  boardId: string | null
  href: string
  className: string
  children: React.ReactNode
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<ErrorKey | null>(null)

  if (projectId === boardId) {
    return (
      <Link href={href} className={className}>
        {children}
      </Link>
    )
  }

  return (
    <>
      {/* Not loaded ahead: until the tap it would be the other project's page. */}
      <Link
        href={href}
        prefetch={false}
        aria-busy={isPending}
        className={className}
        onClick={(e) => {
          // A new tab or window is the browser's business.
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
          e.preventDefault()
          if (isPending) return
          setError(null)
          startTransition(async () => {
            const result = await trySend(chooseProject(classId, projectId))
            if (result.error) setError(result.error)
            else router.push(href)
          })
        }}
      >
        {children}
      </Link>
      <FormError error={error} />
    </>
  )
}
