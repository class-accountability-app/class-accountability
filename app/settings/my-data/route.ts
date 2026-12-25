import { NextResponse } from 'next/server'
import { getLocale, getTranslations } from 'next-intl/server'
import type { Locale } from '@/i18n/config'
import { createClient } from '@/lib/supabase/server'
import { CONTACT_EMAIL } from '@/lib/contact'
import { tokyoToday } from '@/lib/date'
import { logServerError } from '@/lib/errors'
import { myDataText, type MyData } from '@/lib/my-data'

// 設定 → 「自分のデータをダウンロード」 (0067). my_data() takes no argument and
// answers only about whoever is logged in; nothing of it is stored or logged.
export async function GET() {
  const supabase = await createClient()
  const [{ data, error }, t, locale] = await Promise.all([supabase.rpc('my_data'), getTranslations(), getLocale()])
  if (error || !data) {
    if (error) logServerError('myData', error)
    // Relative, so it stays on whatever address the app is opened at.
    return new NextResponse(null, { status: 303, headers: { Location: '/settings?download=failed#my-data' } })
  }
  const words = t as unknown as (key: string, values?: Record<string, string | number>) => string
  return new NextResponse(myDataText(data as MyData, words, locale as Locale, CONTACT_EMAIL), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="study-pods-${tokyoToday()}.txt"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
