import type { Metadata } from 'next'
import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { ClassLinkCard } from '@/components/landing/class-link-card'
import {
  AudienceSwitch,
  body,
  card,
  Closing,
  DataCard,
  Eyebrow,
  Faq,
  inlineLink,
  primaryCta,
  rise,
  section,
  SectionHeading,
  StepNumber,
} from '@/components/landing/parts'
import { TeacherPreview } from '@/components/landing/teacher-preview'
import { CLASS_PLAN_PRICE_YEN } from '@/lib/class-plan'
import { CONTACT_EMAIL, PRICING_PATH, PRIVACY_POLICY_PATH, TEACHER_DEMO_PATH, TEACHERS_PATH } from '@/lib/contact'
import { TEACHER_START_PATH } from '@/lib/first-run'

// The teachers' landing page (先生の方へ 2026-12-24; a landing page of its own,
// next to the students' at /, since 2026-12-31): what a teacher sees and never
// sees, setting up, the class link, what happens during the course, the price
// and questions. Public, in both languages. The two lists must say the same as
// the privacy policy's organizerText, and the price the same as the class
// page's Plan card (0057). The start buttons lead to /start/teacher: logged
// out, the proxy sends it through login, and /welcome then skips its question.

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

export default async function TeachersPage() {
  const [t, tTeacher] = await Promise.all([getTranslations('forTeachers'), getTranslations('teacher')])

  return (
    <div className="landing flex flex-col overflow-x-clip text-ink">
      <AudienceSwitch current="teacher" />

      {/* Hero */}
      <section
        aria-labelledby="teachers-title"
        className="mx-auto grid w-full max-w-[1440px] grid-cols-[minmax(0,1fr)] gap-10 px-5 pt-9 pb-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-center lg:gap-[72px] lg:px-[120px] lg:pt-16 lg:pb-28"
      >
        <div>
          <p className="mb-4 font-meta text-[13px] tracking-[0.04em] text-muted lg:mb-5 lg:text-sm" style={rise(0.1)}>
            {t('eyebrow')}
          </p>
          <h1 id="teachers-title" className="font-heading text-[31px] leading-[1.5] font-bold text-balance lg:text-[46px] lg:leading-[1.45]" style={rise(0.2)}>
            {t.rich('title', { mark: (chunks) => <span className="lp-mark text-accent-text">{chunks}</span> })}
          </h1>
          <p className={`mt-6 max-w-[560px] text-base leading-[1.9] lg:mt-7 lg:text-lg ${body}`} style={rise(0.35)}>
            {t('lead')}
          </p>
          <div className="mt-7 flex flex-col gap-3 lg:mt-10 lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-5 lg:gap-y-3" style={rise(0.5)}>
            <Link href={TEACHER_START_PATH} className={`${primaryCta} w-full lg:w-auto`}>
              {t('start')}
            </Link>
            <Link href={TEACHER_DEMO_PATH} className={`inline-flex min-h-11 items-center self-center whitespace-nowrap lg:ml-3 lg:self-auto ${inlineLink}`}>
              {t('demoLink')}
            </Link>
          </div>
          <p className="mt-4 font-meta text-[13px] text-muted lg:mt-5" style={rise(0.6)}>
            {t('startHint')}
          </p>
        </div>
        <TeacherPreview />
      </section>

      {/* Setting up */}
      <section aria-labelledby="teachers-steps" className={section}>
        <Eyebrow>{t('steps.eyebrow')}</Eyebrow>
        <SectionHeading id="teachers-steps">{t('steps.heading')}</SectionHeading>
        <ol className="mt-8 grid gap-4 lg:mt-12 lg:grid-cols-3 lg:gap-6">
          {([1, 2, 3] as const).map((n) => (
            <li key={n} className={`${card} flex flex-col gap-3.5 p-6 lg:p-8`} style={rise(0.15 + n * 0.15)}>
              <StepNumber n={`0${n}`} />
              <h3 className="font-heading text-xl font-bold lg:text-[22px]">{t(`steps.title${n}`)}</h3>
              <p className={`text-base leading-[1.85] ${body}`}>{t(`steps.body${n}`)}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* The class link */}
      <section
        aria-labelledby="teachers-link"
        className={`${section} grid grid-cols-[minmax(0,1fr)] gap-7 lg:grid-cols-2 lg:items-center lg:gap-[72px]`}
      >
        <div>
          <Eyebrow>{t('classLink.eyebrow')}</Eyebrow>
          <SectionHeading id="teachers-link">{t('classLink.heading')}</SectionHeading>
          <p className={`mt-4 text-base leading-[1.85] lg:text-lg ${body}`} style={rise(0.3, 0.6)}>
            {t('classLink.body')}
          </p>
        </div>
        <ClassLinkCard />
      </section>

      {/* During the course */}
      <section aria-labelledby="teachers-during" className={section}>
        <Eyebrow>{t('during.eyebrow')}</Eyebrow>
        <SectionHeading id="teachers-during">{t('during.heading')}</SectionHeading>
        <ul className="mt-8 grid gap-4 lg:mt-12 lg:grid-cols-3 lg:gap-6">
          {(
            [
              [t('during.paceTitle'), t('during.paceBody', { onTrack: tTeacher('pace.onTrack'), behind: tTeacher('pace.behind') })],
              [t('during.announceTitle'), t('during.announceBody')],
              [t('during.reportTitle'), t('during.reportBody')],
            ] as const
          ).map(([title, text], i) => (
            <li key={title} className={`${card} flex flex-col gap-3 p-6 lg:p-8`} style={rise(0.3 + i * 0.15)}>
              <h3 className="font-heading text-xl font-bold lg:text-[22px]">{title}</h3>
              <p className={`text-base leading-[1.85] ${body}`}>{text}</p>
            </li>
          ))}
        </ul>
        <p className="mt-8">
          <Link href={TEACHER_DEMO_PATH} className={`inline-flex min-h-11 items-center ${inlineLink}`}>
            {t('demoLink')}
          </Link>
        </p>
      </section>

      {/* Visible and not visible */}
      <section aria-labelledby="teachers-sees" className={section}>
        <Eyebrow>{t('sees.eyebrow')}</Eyebrow>
        <SectionHeading id="teachers-sees">{t('sees.heading')}</SectionHeading>
        <p className={`mt-4 text-base leading-[1.85] lg:text-lg ${body}`} style={rise(0.3, 0.6)}>
          {t('sees.lead')}
        </p>
        <div className="mt-8 grid gap-4 lg:mt-12 lg:grid-cols-2 lg:gap-6">
          <DataCard
            title={t('sees.yesTitle')}
            stamp={t('sees.yesStamp')}
            stampClass="border-status-active text-status-active"
            stampAnimation="lp-box-l 0.5s cubic-bezier(.2,1.4,.4,1) 0.9s both"
            items={[t('sees.yes1'), t('sees.yes2'), t('sees.yes3'), t('sees.yes4')]}
            delay={0.3}
          />
          <DataCard
            title={t('sees.noTitle')}
            stamp={t('sees.noStamp')}
            stampClass="border-accent-text text-accent-text"
            stampAnimation="lp-box 0.5s cubic-bezier(.2,1.4,.4,1) 1.1s both"
            items={[t('sees.no1'), t('sees.no2'), t('sees.no3'), t('sees.no4'), t('sees.no5')]}
            delay={0.45}
          />
        </div>
        <p className={`mt-8 text-base leading-[1.85] ${body}`}>{t('sees.note')}</p>
      </section>

      {/* Price */}
      <section aria-labelledby="teachers-price" className={section}>
        <Eyebrow>{t('price.eyebrow')}</Eyebrow>
        <SectionHeading id="teachers-price">{t('price.heading')}</SectionHeading>
        <div className={`${card} mt-8 flex flex-col gap-1 p-6 text-base leading-[1.85] lg:mt-12 lg:p-8 ${body}`} style={rise(0.3)}>
          <p>{t('price.paid', { price: CLASS_PLAN_PRICE_YEN })}</p>
          <p>{t('price.students')}</p>
          <p className="text-sm text-muted">{t('price.term')}</p>
          <p className="mt-2">
            <Link href={PRICING_PATH} className={`inline-flex min-h-11 items-center ${inlineLink}`}>
              {t('price.link')}
            </Link>
          </p>
        </div>
      </section>

      <Faq
        id="teachers-faq"
        eyebrow={t('faq.eyebrow')}
        heading={t('faq.heading')}
        items={[
          { q: t('faq.needQ'), a: t('faq.needA') },
          { q: t('faq.teamsQ'), a: t('faq.teamsA') },
          { q: t('faq.googleQ'), a: t('faq.googleA') },
          { q: t('faq.gradesQ'), a: t('faq.gradesA') },
          {
            q: t('faq.dataQ'),
            a: (
              <>
                {t('faq.dataA')}{' '}
                <Link href={PRIVACY_POLICY_PATH} className={inlineLink}>
                  {t('faq.privacyLink')}
                </Link>
              </>
            ),
          },
          { q: t('faq.accountQ'), a: t('faq.accountA') },
          {
            q: t('faq.contactQ'),
            a: t.rich('question', {
              email: () => (
                <a href={`mailto:${CONTACT_EMAIL}`} className={inlineLink}>
                  {CONTACT_EMAIL}
                </a>
              ),
            }),
          },
        ]}
      />

      <Closing heading={t('closing.heading')} text={t('closing.body')} cta={t('start')} href={TEACHER_START_PATH} />
    </div>
  )
}
