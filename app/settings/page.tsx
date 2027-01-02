import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getLocale, getTranslations } from 'next-intl/server'
import { createPageClient } from '@/lib/supabase/server'
import { LocaleForm } from '@/components/locale-form'
import { locales, type Locale } from '@/i18n/config'
import { addDaysYmd, formatDate, formatTimeAgo, tokyoToday } from '@/lib/date'
import { accountType } from '@/lib/account-type'
import { AWAY_MAX_DAYS, isAway } from '@/lib/away'
import { DELETE_ACCOUNT_PATH, MY_DATA_PATH, PRICING_PATH, PRIVACY_POLICY_PATH, TERMS_PATH } from '@/lib/contact'
import { feedbackUrl } from '@/lib/feedback'
import { DisplayNameForm } from './display-name-form'
import { InstallRow } from './install-row'
import { PushRow } from './push-row'
import { GoogleRow } from './google-row'
import { OnlineRow } from './online-row'
import { AwayRow } from './away-row'
import { CalendarRow } from './calendar-row'
import { SignOutForm } from '@/components/sign-out-form'
import { pageTitle } from '@/lib/page-title'

export const generateMetadata = () => pageTitle('settings')

const LANGUAGE_NAMES = { ja: '日本語', en: 'English' } as const

// Soft pastel (2026-11-06): 20px white cards on the porcelain page.
const sectionClass = 'rule-card flex flex-col'
const rowClass =
  'flex min-h-[52px] w-full items-center justify-between text-[15px] font-semibold'

function Chevron() {
  return (
    <svg
      aria-hidden
      className="ml-3 shrink-0"
      width="8"
      height="14"
      viewBox="0 0 10 16"
      fill="none"
      stroke="var(--muted)"
      strokeWidth="1.8"
      strokeLinecap="round"
    >
      <path d="M2 2l6 6-6 6" />
    </svg>
  )
}

// Screen 13. Of its two notification switches only the one for pushes is built
// (Prompt 10); there are no email nudges, so no 「メールでも受け取る」.
export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ download?: string }> }) {
  const downloadFailed = (await searchParams).download === 'failed'
  const supabase = await createPageClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const feedback = feedbackUrl(process.env.NEXT_PUBLIC_FEEDBACK_URL)

  if (!user) {
    redirect('/login')
  }

  const [{ data: profile }, t, tGoogle, locale, { data: hasGoogle }, { data: presence }, { data: awayRow, error: awayError }, { data: feed, error: feedError }, { data: myTeam }] = await Promise.all([
    supabase.from('profiles').select('display_name, can_create_classes, is_student').eq('id', user.id).single(),
    getTranslations('settings'),
    getTranslations('google'),
    getLocale(),
    supabase.rpc('has_google_connection'),
    supabase.from('member_presence').select('share_online').eq('user_id', user.id).maybeSingle(),
    // 0049: my own away day (errors before that migration: the row is hidden).
    supabase.from('member_presence').select('away_until').eq('user_id', user.id).maybeSingle(),
    // 0062: my calendar feed (errors before that migration: hidden).
    supabase.from('calendar_feeds').select('created_at, last_fetched_at').eq('user_id', user.id).maybeSingle(),
    supabase.from('pairing_members').select('pairing_id').eq('user_id', user.id).limit(1).maybeSingle(),
  ])
  const today = tokyoToday()
  const awayUntil = isAway(awayRow?.away_until) ? (awayRow!.away_until as string) : null

  // Online status, away days, Google and the calendar feed all belong to being
  // in a team, so a teacher who is in none doesn't get them. Something that is
  // already on always shows, to turn it off.
  const type = accountType(profile)
  const studies = myTeam !== null || type !== 'teacher'
  const showAway = !awayError && (awayUntil !== null || studies)
  const showGoogle = hasGoogle === true || studies
  const showCalendar = !feedError && (feed !== null || studies)

  const emailNoteId = 'settings-email-note'

  return (
    <div className="flex flex-1 flex-col px-4 pt-7 pb-8 sm:px-6">
      <div className="mx-auto flex w-full max-w-md flex-col gap-7 md:max-w-xl lg:max-w-5xl">
        <h1 className="px-0.5 font-heading text-[28px] leading-tight font-bold text-ink lg:text-[36px]">{t('title')}</h1>
        {/* Two columns from 1024px: you and your notifications on the left,
            connections, language and the links on the right. */}
        <div className="grid gap-7 lg:grid-cols-2 lg:items-start">
        <div className="flex min-w-0 flex-col gap-7">

        <section aria-labelledby="settings-profile" className={`${sectionClass} gap-2.5 px-5 py-5`}>
          <h2 id="settings-profile" className="font-heading text-xl font-bold text-ink">
            {t('profileHeading')}
          </h2>
          <DisplayNameForm currentName={profile?.display_name ?? ''} emailNoteId={emailNoteId} />
          {/* The student's own address, from their session. It is not in
              profiles, so no classmate can ever read it. */}
          <p id={emailNoteId} className="text-[13px] text-muted [overflow-wrap:anywhere]">
            {t('email', { email: user.email ?? '' })}
          </p>
          {type && <p className="text-[13px] text-muted">{t(`accountType.${type}`)}</p>}
        </section>

        <section
          aria-labelledby="settings-notifications"
          className={`${sectionClass} px-5 pt-2 pb-3`}
        >
          <h2 id="settings-notifications" className="mt-3 font-heading text-xl font-bold text-ink">
            {t('notificationsHeading')}
          </h2>
          <PushRow audience={studies ? 'student' : 'teacher'} />
          {studies && (
            <div className="border-t border-border">
              <OnlineRow initialOn={presence?.share_online ?? true} />
            </div>
          )}
          {showAway && (
            <div className="border-t border-border">
              <AwayRow
                initialUntil={awayUntil}
                initialLabel={awayUntil ? formatDate(awayUntil, locale as Locale) : null}
                min={today}
                max={addDaysYmd(today, AWAY_MAX_DAYS)}
              />
            </div>
          )}
        </section>
        </div>

        <div className="flex min-w-0 flex-col gap-7">

        {showGoogle && (
          <section aria-labelledby="settings-google" className={`${sectionClass} gap-2.5 px-5 py-5`}>
            <h2 id="settings-google" className="font-heading text-xl font-bold text-ink">
              {tGoogle('settingsHeading')}
            </h2>
            <GoogleRow connected={hasGoogle === true} />
          </section>
        )}

        {showCalendar && (
          <section aria-labelledby="settings-calendar" className={`${sectionClass} gap-2.5 px-5 py-5`}>
            <h2 id="settings-calendar" className="font-heading text-xl font-bold text-ink">
              {t('calendar.heading')}
            </h2>
            <CalendarRow
              on={feed !== null}
              lastRead={feed?.last_fetched_at ? formatTimeAgo(feed.last_fetched_at, locale as Locale) : null}
            />
          </section>
        )}

        <section aria-labelledby="settings-language" className={`${sectionClass} gap-2.5 px-5 py-5`}>
          <h2 id="settings-language" className="font-heading text-xl font-bold text-ink">
            {t('languageHeading')}
          </h2>
          {/* Two submit buttons on the existing locale action: works before
              hydration, and aria-pressed says which language is on. */}
          <LocaleForm
            role="group"
            aria-labelledby="settings-language"
            className="flex gap-1 rounded-full bg-surface-container p-1"
          >
            {locales.map((option) => {
              const isCurrent = option === locale
              return (
                <button
                  key={option}
                  type="submit"
                  name="locale"
                  value={option}
                  lang={option}
                  aria-pressed={isCurrent}
                  className={`min-h-11 flex-1 rounded-full px-2 py-1.5 text-sm font-semibold ${
                    isCurrent ? 'bg-ink text-surface' : 'text-ink hover:bg-surface'
                  }`}
                >
                  {LANGUAGE_NAMES[option]}
                </button>
              )
            })}
          </LocaleForm>
        </section>

        <section className={`${sectionClass} px-5 py-2`}>
          <InstallRow rowClass={rowClass} />
          {/* The pilot's feedback form (lib/feedback.ts), when one is set. */}
          {feedback && (
            <a
              href={feedback}
              target="_blank"
              rel="noopener noreferrer"
              className={`${rowClass} border-b border-border text-ink`}
            >
              <span className="flex flex-col py-2">
                {t('feedback')}
                <span className="text-[13px] font-normal text-muted">{t('feedbackHint')}</span>
              </span>
              <Chevron />
            </a>
          )}
          <Link href={PRIVACY_POLICY_PATH} className={`${rowClass} border-b border-border text-ink`}>
            {t('privacyPolicy')}
            <Chevron />
          </Link>
          <Link href={TERMS_PATH} className={`${rowClass} border-b border-border text-ink`}>
            {t('terms')}
            <Chevron />
          </Link>
          <Link href={PRICING_PATH} className={`${rowClass} border-b border-border text-ink`}>
            {t('pricing')}
            <Chevron />
          </Link>
          {/* A plain link: the answer is a file, so there is no page to open. */}
          <a
            id="my-data"
            href={MY_DATA_PATH}
            aria-describedby={downloadFailed ? 'my-data-error' : undefined}
            className={`${rowClass} scroll-mt-4 border-b border-border text-ink`}
          >
            <span className="flex flex-col py-2">
              {t('myData')}
              <span className="text-[13px] font-normal text-muted">{t('myDataHint')}</span>
              {downloadFailed && (
                <span id="my-data-error" role="alert" className="text-[13px] font-normal text-error">
                  {t('myDataError')}
                </span>
              )}
            </span>
            <Chevron />
          </a>
          {/* Deleting by email is still possible; the page says how. */}
          <Link
            href={DELETE_ACCOUNT_PATH}
            className={`${rowClass} border-b border-border text-ink`}
          >
            {t('deleteAccount')}
            <Chevron />
          </Link>
          <SignOutForm buttonClassName={`${rowClass} text-left text-accent-text`}>
            {t('signOut')}
            <Chevron />
          </SignOutForm>
        </section>
        </div>
        </div>
      </div>
    </div>
  )
}
