import Link from 'next/link'
import { NextIntlClientProvider } from 'next-intl'
import { getLocale, getMessages, getTranslations } from 'next-intl/server'
import type { Locale } from '@/i18n/config'
import { primaryButtonClass } from '@/components/buttons'
import { DemoProvider } from '@/components/teacher/demo/demo-provider'
import { appOrigin } from '@/lib/app-origin'
import { demoMessages } from '@/lib/client-messages'
import { TEACHERS_PATH } from '@/lib/contact'
import { demoClass } from '@/lib/demo-class'
import { TEACHER_START_PATH } from '@/lib/first-run'
import { joinUrl } from '@/lib/join-link'
import { qrSvg } from '@/lib/qr'

// The public demo for teachers: the class page, a team's board and the report
// of an invented class, which anyone can try without an account (2027-01-01).
// They are the app's own screens, so the demo can't promise something the app
// doesn't have. Nothing here reads or writes the database: the class lives in
// the browser (DemoProvider), above the three pages, and a reload starts over.
export default async function TeacherDemoLayout({ children }: { children: React.ReactNode }) {
  const [t, locale, origin, messages] = await Promise.all([
    getTranslations('forTeachers'),
    getLocale() as Promise<Locale>,
    appOrigin(),
    getMessages(),
  ])
  const now = new Date()
  const demo = demoClass(locale, now)

  return (
    <NextIntlClientProvider messages={demoMessages(messages)}>
      {/* The names are in the page's language: another language is another class. */}
      <DemoProvider key={locale} initial={demo} now={now.toISOString()} origin={origin} initialQr={await qrSvg(joinUrl(origin, demo.code))}>
        <div className="flex flex-col px-4 pt-7 sm:px-6 print:px-0 print:pt-0 print:pb-5">
          <div className="mx-auto flex w-full max-w-md flex-col gap-3 md:max-w-xl lg:max-w-6xl">
            <Link
              href={TEACHERS_PATH}
              className="print-hidden -ml-2 inline-flex min-h-11 items-center self-start rounded-full px-2 text-sm font-semibold text-ink hover:bg-surface-container"
            >
              {t('demo.back')}
            </Link>
            {/* Printed too: a report of the demo must not pass for a real one. */}
            <div role="note" className="rule-card tint-hudson px-5 py-4 text-ink">
              <p className="text-[15px] leading-7 font-bold">{t('demo.label')}</p>
              <p className="text-sm leading-7">{t('demo.note')}</p>
            </div>
          </div>
        </div>
        {children}
        <div className="print-hidden flex flex-col px-4 pb-7 sm:px-6">
          <section
            aria-labelledby="demo-closing"
            className="rule-card mx-auto flex w-full max-w-md flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center sm:justify-between md:max-w-xl lg:max-w-6xl"
          >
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
      </DemoProvider>
    </NextIntlClientProvider>
  )
}
