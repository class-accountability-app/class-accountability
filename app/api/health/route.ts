import { NextResponse } from 'next/server'
import { logServerError } from '@/lib/errors'
import { healthReport } from '@/lib/health'
import { createClient } from '@/lib/supabase/server'

// Longer than a slow answer, shorter than the caller's own limit
// (scripts/check-health.mjs), so a hanging database is reported as failing.
const DATABASE_TIMEOUT_MS = 8000

// Is the app up, and does it reach the database? Read twice an hour by
// .github/workflows/health.yml, with no login. 200 = ok, 503 = failing.
// Public: what it may say is in lib/health.ts.
export async function GET() {
  const supabase = await createClient()
  // The login page's own question (0056): the cheapest one a logged-out
  // visitor may ask that Postgres itself has to answer.
  const { error } = await supabase
    .rpc('signup_university_only')
    .abortSignal(AbortSignal.timeout(DATABASE_TIMEOUT_MS))
  if (error) logServerError('health', error)

  const report = healthReport({ database: !error })
  return NextResponse.json(report, {
    status: report.status === 'ok' ? 200 : 503,
    headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  })
}
