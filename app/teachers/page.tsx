import type { Metadata } from 'next'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { getTranslations } from 'next-intl/server'
import { primaryButtonClass, secondaryButtonClass } from '@/components/buttons'
import { CLASS_PLAN_PRICE_YEN } from '@/lib/class-plan'
import { CONTACT_EMAIL, TEACHER_DEMO_PATH, TEACHERS_PATH } from '@/lib/contact'
import { TEACHER_START_PATH } from '@/lib/first-run'

// 先生の方へ (2026-12-24): what a teacher sees and never sees, setting up,
// what happens during the course, and the price. Public, in both languages.
// The two lists must say the same as the privacy policy's organizerText, and
// the price the same as the class page's Plan card (0057). The start button
// leads to /start/teacher: logged out, the proxy sends it through login, and
// /welcome then skips its question.

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('metadata')
  const title = t('teachersTitle')
  const description = t('teachersDescription')
  return {
    title,
    description,
    robots: { index: true, follow: true },
    alternates: { canonical: TEACHERS_PATH },
    openGraph: { title, description, url: TEACHERS_PATH },
  }
}

function Section({ id, title, lead, children }: { id: string; title: string; lead?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-5">
      <div>
        <h2 id={id} className="font-heading text-2xl leading-[1.45] font-bold text-balance text-ink lg:text-[32px]">
          {title}
        </h2>
        {lead && <p className="mt-1 text-base leading-7 text-ink">{lead}</p>}
      </div>
      {children}
    </section>
  )
}

function ListCard({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="rule-card px-5 py-5 lg:px-7 lg:py-6">
      <h3 className="mb-2 font-heading text-lg leading-7 font-bold text-ink">{title}</h3>
      <ul className="flex list-disc flex-col gap-1.5 pl-[1.2em] text-base leading-7 text-ink">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  )
}

export default async function TeachersPage() {
  const [t, tTeacher] = await Promise.all([getTranslations('forTeachers'), getTranslations('teacher')])
  const actions = (
    <div className="flex flex-col gap-3 sm:flex-row">
      <Link href={TEACHER_START_PATH} className={primaryButtonClass}>
        {t('start')}
      </Link>
      <Link href={TEACHER_DEMO_PATH} className={secondaryButtonClass}>
        {t('demoLink')}
      </Link>
    </div>
  )

  return (
    <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-14 px-5 pt-10 pb-16 lg:gap-20 lg:px-10 lg:pt-20 lg:pb-28">
      <header className="flex max-w-[720px] flex-col">
        <p className="font-meta text-[13px] leading-7 tracking-[0.04em] text-muted lg:text-sm">{t('eyebrow')}</p>
        <h1 className="mt-2 font-heading text-[30px] leading-[1.4] font-bold text-balance text-ink lg:text-[44px]">{t('title')}</h1>
        <p className="mt-5 mb-7 text-base leading-[1.9] text-ink lg:text-lg">{t('lead')}</p>
        {actions}
        <p className="mt-3 text-[13px] leading-7 text-muted">{t('startHint')}</p>
      </header>

      <Section id="teachers-sees" title={t('sees.heading')} lead={t('sees.lead')}>
        <div className="grid gap-4 md:grid-cols-2 lg:gap-6">
          <ListCard title={t('sees.yesTitle')} items={[t('sees.yes1'), t('sees.yes2'), t('sees.yes3'), t('sees.yes4')]} />
          <ListCard title={t('sees.noTitle')} items={[t('sees.no1'), t('sees.no2'), t('sees.no3'), t('sees.no4'), t('sees.no5')]} />
        </div>
        <p className="text-base leading-7 text-ink">{t('sees.note')}</p>
      </Section>

      <Section id="teachers-steps" title={t('steps.heading')}>
        <ol className="rule-card flex flex-col px-5 py-2 lg:px-7">
          {([1, 2, 3] as const).map((n) => (
            <li key={n} className="flex gap-4 border-b border-dashed border-ink/15 py-5 last:border-b-0 lg:gap-6">
              <span
                aria-hidden
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border-[1.5px] border-ink font-meta text-[15px] text-ink"
              >
                {n}
              </span>
              <div>
                <h3 className="font-heading text-lg leading-7 font-bold text-ink">{t(`steps.title${n}`)}</h3>
                <p className="mt-1 text-base leading-7 text-ink">{t(`steps.body${n}`)}</p>
              </div>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="teachers-during" title={t('during.heading')}>
        <dl className="grid gap-x-10 gap-y-6 md:grid-cols-3">
          {(
            [
              [t('during.paceTitle'), t('during.paceBody', { onTrack: tTeacher('pace.onTrack'), behind: tTeacher('pace.behind') })],
              [t('during.announceTitle'), t('during.announceBody')],
              [t('during.reportTitle'), t('during.reportBody')],
            ] as const
          ).map(([title, text]) => (
            <div key={title} className="border-t-[1.5px] border-ink pt-4">
              <dt className="font-heading text-lg leading-7 font-bold text-ink">{title}</dt>
              <dd className="mt-1 text-base leading-7 text-ink">{text}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section id="teachers-price" title={t('price.heading')}>
        <div className="rule-card flex flex-col gap-1 px-5 py-5 text-base leading-7 text-ink lg:px-7 lg:py-6">
          <p className="font-heading text-lg font-bold">{t('price.free')}</p>
          <p>{t('price.paid', { price: CLASS_PLAN_PRICE_YEN })}</p>
          <p>{t('price.students')}</p>
          <p className="text-sm text-muted">{t('price.term')}</p>
        </div>
        {actions}
        <p className="text-base leading-7 text-ink">
          {t.rich('question', {
            email: () => (
              <a href={`mailto:${CONTACT_EMAIL}`} className="text-accent-text underline underline-offset-4">
                {CONTACT_EMAIL}
              </a>
            ),
          })}
        </p>
      </Section>

      <Link href="/" className="inline-flex min-h-11 items-center self-start font-semibold text-accent-text underline underline-offset-4">
        {t('home')}
      </Link>
    </div>
  )
}
