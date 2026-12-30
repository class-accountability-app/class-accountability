'use client'

import { useId, useState } from 'react'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { secondaryButtonClass } from '@/components/buttons'
import { useStepFocus } from '@/components/use-step-focus'
import { RegisterTeacher } from '@/components/teacher/register-teacher'

// 設定's 「授業で使う（先生の方）」 (0059): anyone who teaches registers
// themselves. A confirm step says what changes before anything is saved;
// after saving, the class list's create form opens.
export const TEACHER_ROW_ID = 'teacher'

export function TeacherRow({ registered }: { registered: boolean }) {
  const t = useTranslations('settings.teacher')
  const titleId = useId()
  const [confirming, setConfirming] = useState(false)
  const { openerRef, stepRef } = useStepFocus<HTMLHeadingElement>(confirming)

  if (registered) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm leading-7 text-ink">{t('done')}</p>
        <Link href="/classes#create-class" className={`${secondaryButtonClass} self-start`}>
          ＋ {t('createLink')}
        </Link>
      </div>
    )
  }

  if (!confirming) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm leading-7 text-muted">{t('intro')}</p>
        <button ref={openerRef} type="button" className={`${secondaryButtonClass} self-start`} onClick={() => setConfirming(true)}>
          {t('open')}
        </button>
      </div>
    )
  }

  return (
    <RegisterTeacher
      titleRef={stepRef}
      titleId={titleId}
      cancelLabel={t('cancel')}
      onCancel={() => setConfirming(false)}
      title={t('confirmTitle')}
    />
  )
}
