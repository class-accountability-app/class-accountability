import { createPageClient } from '@/lib/supabase/server'
import type { FinishedProjectRow, TeamProjectRow } from '@/lib/teacher-board'
import type { TeamSummaryRow } from '@/lib/team-summary'
import { TeamSummaryView } from './team-summary-view'

type RosterName = { display_name: string; team_no: number | null; team_name: string | null }

// The organizer's view of the class (0027, project first), from
// class_team_summary(), which returns no ids or per-person numbers.
// Since 0036 the organizer also sees who is in each team: names come from
// class_roster(), matched by team number (both count active teams in creation
// order). Before 0036 the names are simply left out.
export async function TeamSummary({ classId }: { classId: string }) {
  const supabase = await createPageClient()
  const [{ data, error }, { data: rosterRows }, { data: health }, { data: boardRows }, { data: finishedRows }] = await Promise.all([
    supabase.rpc('class_team_summary', { p_class: classId }),
    supabase.rpc('class_roster', { p_class: classId }),
    // 0042: Google links that can't be read or haven't been counted for a day.
    supabase.rpc('class_google_health', { p_class: classId }).maybeSingle<{ links: number; lost: number; stuck: number }>(),
    // 0046: which project each line is, for the link to its read-only board
    // (errors before that migration: then there are simply no links).
    supabase.rpc('organizer_class_teams', { p_class: classId }),
    // 0061: finished projects, for their board and report (none before it).
    supabase.rpc('organizer_finished_projects', { p_class: classId }),
  ])
  if (error) return null

  return (
    <TeamSummaryView
      rows={(data as TeamSummaryRow[] | null) ?? []}
      roster={(rosterRows as RosterName[] | null) ?? []}
      health={health}
      boards={(boardRows as TeamProjectRow[] | null) ?? []}
      finished={(finishedRows as FinishedProjectRow[] | null) ?? []}
      csv={{ href: `/classes/${classId}/team-summary` }}
      boardHref={(id) => `/classes/${classId}/teams/${id}`}
      reportHref={(id) => `/classes/${classId}/teams/${id}/report`}
    />
  )
}
