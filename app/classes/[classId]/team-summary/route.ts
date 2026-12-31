import { NextResponse } from 'next/server'
import { getTranslations } from 'next-intl/server'
import { createClient } from '@/lib/supabase/server'
import { teamSummaryCsv, type TeamSummaryRow } from '@/lib/team-summary'

// The organizer's team summary as CSV (feature batch 1). class_team_summary()
// returns rows only to this class's organizer (0027), so anyone else gets an
// empty file; no names or per-person numbers are in it.
export async function GET(_req: Request, { params }: { params: Promise<{ classId: string }> }) {
  const { classId } = await params
  const supabase = await createClient()
  const [{ data, error }, t] = await Promise.all([
    supabase.rpc('class_team_summary', { p_class: classId }),
    getTranslations('teacher.csv'),
  ])
  if (error) return new NextResponse(null, { status: 404 })
  return new NextResponse(teamSummaryCsv((data as TeamSummaryRow[] | null) ?? [], t), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="team-summary.csv"',
      'Cache-Control': 'private, no-store',
    },
  })
}
