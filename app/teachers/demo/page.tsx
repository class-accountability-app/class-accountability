import type { Metadata } from 'next'
import Link from 'next/link'
import { getLocale, getTranslations } from 'next-intl/server'
import type { Locale } from '@/i18n/config'
import { primaryButtonClass } from '@/components/buttons'
import { TeamBoardView } from '@/components/teacher/team-board-view'
import { TEACHER_DEMO_PATH, TEACHERS_PATH } from '@/lib/contact'
import { demoBoard } from '@/lib/demo-board'
import { TEACHER_START_PATH } from '@/lib/first-run'

// The teacher's board (0046) with an invented team, for anyone (2026-12-24).
// It is the real component, so it can't promise a screen the app doesn't
// have. Nothing here reads the database.

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('metadata')
  return {
    title: { absolute: t('teacherDemoTitle') },
    robots: { index: true, follow: true },
    alternates: { canonical: TEACHER_DEMO_PATH },
  }
}

export default async function TeacherDemoPage() {
  const [t, locale] = await Promise.all([getTranslations('forTeachers'), getLocale() as Promise<Locale>])

  return (
    <div className="flex flex-1 flex-col px-4 py-7 sm:px-6">
      <div className="mx-auto flex w-full max-w-md flex-col gap-7 md:max-w-xl lg:max-w-5xl">
        <Link
          href={TEACHERS_PATH}
          className="-mb-2 -ml-2 inline-flex min-h-11 items-center self-start rounded-full px-2 text-sm font-semibold text-ink hover:bg-surface-container"
        >
          {t('demo.back')}
        </Link>
        <div role="note" className="rule-card tint-hudson px-5 py-4 text-ink">
          <p className="text-[15px] leading-7 font-bold">{t('demo.label')}</p>
          <p className="text-sm leading-7">{t('demo.note')}</p>
        </div>

        <TeamBoardView board={demoBoard(locale)} />

        <section aria-labelledby="demo-closing" className="rule-card flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 id="demo-closing" className="font-heading text-[17px] leading-7 font-bold text-ink">
              {t('demo.closing')}
            </h2>
            <p className="text-sm leading-7 text-ink">{t('demo.closingBody')}</p>
          </div>
          <Link href={TEACHER_START_PATH} className={primaryButtonClass}>
            {t('start')}
          </Link>
        </section>
      </div>
    </div>
  )
}
