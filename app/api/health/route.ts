import { NextResponse } from 'next/server'
import { logServerError } from '@/lib/errors'
import { backgroundResults, healthReport } from '@/lib/health'
import { createClient } from '@/lib/supabase/server'

// Longer than a slow answer, shorter than the caller's own limit
// (scripts/check-health.mjs), so a hanging database is reported as failing.
const DATABASE_TIMEOUT_MS = 8000

// Is the app up, does it reach the database, and are the background jobs
// working (0068)? Read twice an hour by
// .github/workflows/health.yml, with no login. 200 = ok, 503 = failing.
// Public: what it may say is in lib/health.ts.
export async function GET() {
  const supabase = await createClient()
  // The login page's own question (0056): the cheapest one a logged-out
  // visitor may ask that Postgres itself has to answer.
  const [database, background] = await Promise.all([
    supabase.rpc('signup_university_only').abortSignal(AbortSignal.timeout(DATABASE_TIMEOUT_MS)),
    supabase.rpc('system_health').abortSignal(AbortSignal.timeout(DATABASE_TIMEOUT_MS)),
  ])
  if (database.error) logServerError('health', database.error)
  if (background.error) logServerError('health.background', background.error)

  // Without the database there is no telling about the rest.
  const report = healthReport({
    database: !database.error,
    ...(database.error ? {} : backgroundResults(background.data, background.error)),
  })
  return NextResponse.json(report, {
    status: report.status === 'ok' ? 200 : 503,
    headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  })
}
