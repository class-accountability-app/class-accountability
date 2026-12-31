import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { EmptyState, emptyActionClass } from '@/components/empty-state'

// A teacher who opens a class or team link (0072): it is for students, and the
// database would refuse them (SP028). Used by /join/{code} and /team/{code}.
export async function StudentsOnly({ eyebrow }: { eyebrow: string }) {
  const t = await getTranslations('join')
  return (
    <div className="flex flex-1 flex-col px-4 pt-7 pb-8 sm:px-6">
      <div className="mx-auto flex w-full max-w-md flex-col gap-5">
        <p className="font-meta text-[13px] text-muted">{eyebrow}</p>
        <EmptyState
          illustration="notFound"
          title={t('teacherTitle')}
          headingLevel="h1"
          body={t('teacherBody')}
          action={
            <Link href="/classes" className={emptyActionClass}>
              {t('teacherAction')}
            </Link>
          }
        />
      </div>
    </div>
  )
}
