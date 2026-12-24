'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { ConfirmDelete } from '@/components/confirm-delete'
import { renewClassCode } from '@/app/classes/[classId]/class-settings-actions'

// 新しいコードにする (0065), in the organizer's クラスに招待する card. It asks
// first: a QR code already on a slide or a wall stops working.
export function RenewClassCode({ classId, code }: { classId: string; code: string }) {
  const t = useTranslations('invite.renew')
  const router = useRouter()
  const doneRef = useRef<HTMLParagraphElement>(null)
  const [replaced, setReplaced] = useState<string | null>(null)
  // Said only once the card above shows the new code.
  const done = replaced !== null && replaced !== code

  useEffect(() => {
    if (done) doneRef.current?.focus()
  }, [done, code])

  return (
    <div className="mt-3.5 flex flex-col gap-1 border-t border-dashed border-border pt-2">
      <ConfirmDelete
        key={code}
        label={t('open')}
        title={t('title')}
        body={t('body')}
        confirm={t('confirm')}
        onDelete={() => renewClassCode(classId)}
        onDone={() => {
          setReplaced(code)
          router.refresh()
        }}
      />
      {done && (
        <p ref={doneRef} tabIndex={-1} role="status" className="text-[13px] leading-6 text-status-active outline-none">
          {t('done')}
        </p>
      )}
    </div>
  )
}
