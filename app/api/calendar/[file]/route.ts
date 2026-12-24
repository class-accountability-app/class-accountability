import { NextResponse } from 'next/server'
import { createTranslator } from 'next-intl'
import { createClient } from '@/lib/supabase/server'
import { appOrigin } from '@/lib/app-origin'
import { logServerError } from '@/lib/errors'
import { feedIcs, tokenFromFile, type Feed } from '@/lib/calendar-feed'

// A student's calendar subscription (0062), read by Google Calendar, Apple
// Calendar or Outlook with no login: /api/calendar/<token>.ics. The database
// checks the token and decides what is in it. Never log the token or the path.
export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const token = tokenFromFile((await params).file)
  if (!token) return new NextResponse(null, { status: 404 })

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('calendar_feed_events', { p_token: token })
  if (error) {
    // 503, not 404: the calendar app keeps what it has and tries again.
    logServerError('calendarFeed', error)
    return new NextResponse(null, { status: 503, headers: { 'Retry-After': '900' } })
  }
  const feed = data as Feed | null
  if (!feed) return new NextResponse(null, { status: 404, headers: { 'Cache-Control': 'private, no-store' } })

  // The feed's own language: a calendar app sends no language cookie, so
  // getTranslations() (cookie, then Accept-Language) would guess.
  const locale = feed.locale === 'en' ? 'en' : 'ja'
  const messages = (await import(`@/messages/${locale}.json`)).default as typeof import('@/messages/ja.json')
  const t = createTranslator({ locale, messages, namespace: 'calendarFeed' })
  const body = feedIcs(
    feed,
    {
      name: t('name'),
      due: (title) => t('due', { title }),
      checkin: (project) => t('checkin', { project }),
    },
    await appOrigin()
  )
  return new NextResponse(body, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="study-pods.ics"',
      'Cache-Control': 'private, max-age=900',
      'X-Robots-Tag': 'noindex',
      'Referrer-Policy': 'no-referrer',
    },
  })
}
