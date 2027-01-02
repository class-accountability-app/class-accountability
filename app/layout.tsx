import type { Metadata, Viewport } from 'next'
import { Outfit } from 'next/font/google'
import { NextIntlClientProvider } from 'next-intl'
import { getLocale, getMessages, getTranslations } from 'next-intl/server'
import { clientMessages } from '@/lib/client-messages'
import { createClient } from '@/lib/supabase/server'
import { appOrigin } from '@/lib/app-origin'
import { Nav } from '@/components/nav'
import { SideMenu, TabBar } from '@/components/app-nav'
import { accountType } from '@/lib/account-type'
import { isTeacherOnly } from '@/lib/nav'
import { PublicFooter } from '@/components/public-footer'
import { PwaSupport } from '@/components/pwa'
import { PushSync } from '@/components/push'
import { PresencePing } from '@/components/presence'
import { OfflineLogSync } from '@/components/offline-log-sync'
import { KeptPages } from '@/components/kept-pages'
import { LoginAgain } from '@/components/login-again'
import { DoneCelebration } from '@/components/project/done-celebration'
import { LivePresenceProvider } from '@/components/team/live-presence'
import './globals.css'

// Soft pastel (2026-11-06): Outfit for Latin, loaded by next/font. Japanese
// uses the phone's own system font (Hiragino Sans on iPhone, Noto Sans CJK on
// Android), listed in globals.css. A downloaded Noto Sans JP meant hundreds of
// files fetched at build time and broke CI twice when one failed; system
// fonts also load instantly.
const outfit = Outfit({
  variable: '--font-outfit',
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700'],
})

// Everything behind the login is noindex; the landing page (/) and the
// privacy policy override it. The link preview image is app/opengraph-image.png.
// metadataBase is NEXT_PUBLIC_APP_URL in production (www.study-pods.org).
export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = await Promise.all([getTranslations('metadata'), getLocale()])
  return {
    metadataBase: new URL(await appOrigin()),
    // Each page adds its own name (lib/page-title.ts): 設定｜Study Pods.
    title: { default: t('title'), template: t('titleTemplate', { name: '%s' }) },
    description: t('description'),
    robots: { index: false, follow: false },
    openGraph: {
      type: 'website',
      siteName: 'Study Pods',
      locale: locale === 'ja' ? 'ja_JP' : 'en_US',
    },
    twitter: { card: 'summary_large_image' },
    // The installed app on iPhone (the manifest is app/manifest.ts; the
    // favicon and apple-icon come from app/favicon.ico and app/apple-icon.png).
    // 'default' keeps the status bar light with dark text and the page below
    // it; 'black-translucent' would put white text over the cream header.
    appleWebApp: { capable: true, title: 'Study Pods', statusBarStyle: 'default' },
  }
}

// viewport-fit=cover lets the page draw under the iPhone home indicator and,
// in landscape, beside the notch, so env(safe-area-inset-*) is non-zero and
// the tab bar and page gutters can pad for it (globals.css). themeColor is the
// header's surface colour: the status bar and title bar match the header.
// Single theme: no dark-mode variant.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#f5f4f7',
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const [locale, tNav, messages] = await Promise.all([getLocale(), getTranslations('nav'), getMessages()])

  // UI-chrome-only reads: whether the nav shows the app links and sign-out,
  // and the classes the クラス tab needs (one class opens it directly). No
  // change to any page's own auth handling. Without an answer about the login
  // (null) this must not fail: the error page needs a layout to sit in.
  const supabase = await createClient()
  const login = await supabase.auth.getUser().catch(() => null)
  const user = login?.data.user ?? null

  const [{ data: memberships }, { data: teamRows }, { data: myPresence }, { data: profile }] = user
    ? await Promise.all([
        supabase.from('class_memberships').select('class_id, role').eq('user_id', user.id),
        // The classes where I'm in an active team: there the クラス tab opens
        // the team's board instead of the class page.
        supabase
          .from('pairing_members')
          .select('pairing_id, pairings!inner(class_id, status)')
          .eq('user_id', user.id)
          .eq('pairings.status', 'active'),
        // 「オンライン表示」 (0035): whether I announce myself on my teams'
        // live channels (0051). No row yet = on.
        supabase.from('member_presence').select('share_online').eq('user_id', user.id).maybeSingle(),
        supabase.from('profiles').select('can_create_classes, is_student').eq('id', user.id).maybeSingle(),
      ])
    : [{ data: null }, { data: null }, { data: null }, { data: null }]
  const myTeams = (teamRows ?? []) as unknown as { pairing_id: string; pairings: { class_id: string } }[]
  const teamClassIds = new Set(myTeams.map((r) => r.pairings.class_id))
  const classes = (memberships ?? []).map((m) => ({ id: m.class_id, inTeam: teamClassIds.has(m.class_id) }))
  // A teacher's account (0015: organizers are never in a team) gets お知らせ
  // where students have 声かけ, which could never show a teacher anything.
  const teacherOnly = isTeacherOnly(accountType(profile), (memberships ?? []).map((m) => m.role))

  const fontVariables = [outfit]
    .map((font) => font.variable)
    .join(' ')

  return (
    <html lang={locale} className={`${fontVariables} h-full antialiased`}>
      <body className="min-h-full flex flex-col font-body">
        {/* Keyboard users skip the header and menu in one step (WCAG 2.4.1). */}
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-ink focus:px-5 focus:py-3 focus:text-[15px] focus:font-semibold focus:text-page-bg"
        >
          {tNav('skipToContent')}
        </a>
        <NextIntlClientProvider messages={clientMessages(messages)}>
          {/* Live presence on my teams' channels (0051). Always rendered (with
              no teams it does nothing), so joining a first team doesn't
              remount the page. */}
          <LivePresenceProvider
            userId={user?.id ?? ''}
            podIds={myTeams.map((r) => r.pairing_id)}
            share={myPresence?.share_online ?? true}
          >
          <Nav signedIn={!login || user !== null} />
          <div className="flex flex-1">
            {user && <SideMenu classes={classes} teacherOnly={teacherOnly} />}
            <div className="ruled relative flex min-w-0 flex-1 flex-col">
              <main id="main" tabIndex={-1} className="flex flex-1 flex-col outline-none">
                {user && <OfflineLogSync userId={user.id} />}
                {children}
              </main>
            </div>
          </div>
          <PublicFooter signedIn={!login || user !== null} />
          {user && <KeptPages />}
          {user && <TabBar classes={classes} teacherOnly={teacherOnly} />}
          <PwaSupport />
          {user && <PushSync />}
          {user && <PresencePing />}
          {user && <DoneCelebration />}
          {user?.email && <LoginAgain userId={user.id} email={user.email} />}
          </LivePresenceProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  )
}
