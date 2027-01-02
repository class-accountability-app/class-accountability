'use client'

import Link from 'next/link'
import { useState, useSyncExternalStore } from 'react'
import { useTranslations } from 'next-intl'
import { finishSeen, markFinishSeen } from '@/lib/finished-notice'
import { focusHeading } from '@/components/use-step-focus'
import { secondaryButtonClass, smallButtonClass } from '@/components/buttons'

const noSubscribe = () => () => {}

// A teammate finished the team's project: said on Home, with the way to its
// summary, where it can be reopened (0075). Olive, because it is done.
export function ProjectFinishedNotice({
  classId,
  projectId,
  title,
  finishedAt,
  date,
  focusAfter,
}: {
  classId: string
  projectId: string
  title: string
  finishedAt: string
  /** The day it was finished, already as text. */
  date: string
  focusAfter: string
}) {
  const t = useTranslations('home.finished')
  // Hidden on the server and in the first render, as the other notices.
  const seen = useSyncExternalStore(noSubscribe, () => finishSeen(projectId, finishedAt), () => true)
  const [dismissed, setDismissed] = useState(false)
  if (seen || dismissed) return null

  return (
    <section aria-labelledby={`finished-${projectId}`} className="rule-card tint-olive flex flex-col gap-2 px-5 py-5">
      <h2 id={`finished-${projectId}`} className="font-heading text-[17px] leading-7 font-bold text-ink [overflow-wrap:anywhere]">
        {t('title', { title })}
      </h2>
      <p className="text-sm leading-7 text-ink">{t('body', { date })}</p>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-1">
        <button
          type="button"
          className={secondaryButtonClass}
          onClick={() => {
            markFinishSeen(projectId)
            setDismissed(true)
            focusHeading(focusAfter)
          }}
        >
          {t('ok')}
        </button>
        <Link href={`/classes/${classId}/project/history/${projectId}`} className={smallButtonClass}>
          {t('see')}
        </Link>
      </div>
    </section>
  )
}
