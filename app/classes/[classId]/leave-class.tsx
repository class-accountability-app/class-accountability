'use client'

import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { ConfirmDelete } from '@/components/confirm-delete'
import { leaveClass } from './class-settings-actions'

// このクラスを抜ける (0064), at the bottom of a student's class page. What it
// says goes with where they stand: no team, a team that stays, or a team of
// one, which goes with its project.
export function LeaveClass({ classId, name, team }: { classId: string; name: string; team: 'none' | 'stays' | 'alone' }) {
  const t = useTranslations('leaveClass')
  const router = useRouter()
  return (
    <ConfirmDelete
      small
      label={t('open')}
      title={t('title', { name })}
      body={t(`body.${team}`)}
      confirm={t('confirm')}
      onDelete={() => leaveClass(classId, team === 'alone')}
      onDone={() => router.replace('/classes')}
    />
  )
}
