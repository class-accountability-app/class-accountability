import { toCsv } from './csv'
import { daysBetweenYmd, tokyoToday } from './date'

// The teacher's per-team summary (0027 class_team_summary, project first).
// Pure: how far along a team should be by today, and whether it is on track.

// One row of class_team_summary(): a team and one of its active projects, or
// the team alone (has_project false).
export type TeamSummaryRow = {
  team_no: number
  members: number
  has_project: boolean
  start_date: string | null
  deadline: string | null
  task_count: number
  percent: number
  last_activity: string | null
  checkins_this_round: number
  project_title: string | null // 0045; missing before it
}

// The share of the project's days that have passed, 0..100, or null without a
// deadline. Tokyo days: the start day counts as 0%, the deadline as 100%.
export function expectedPercent(startDate: string, deadline: string | null, now: Date = new Date()): number | null {
  if (deadline === null) return null
  const total = daysBetweenYmd(startDate, deadline)
  if (total <= 0) return 100
  const passed = daysBetweenYmd(startDate, tokyoToday(now))
  return Math.round(Math.min(Math.max(passed / total, 0), 1) * 100)
}

export type TeamPace = 'notStarted' | 'onTrack' | 'behind'

// Behind when the team is over 10 points below where it should be today.
// Otherwise on track, but only once anything is under way: at 0% with nothing
// logged and no check-in it is not started, with or without a deadline.
export function teamPace(
  team: { hasProject: boolean; percent: number; startDate: string | null; deadline: string | null; lastActivity: string | null },
  now: Date = new Date(),
): TeamPace {
  if (!team.hasProject || team.startDate === null) return 'notStarted'
  const expected = expectedPercent(team.startDate, team.deadline, now)
  if (expected !== null && team.percent < expected - 10) return 'behind'
  return team.percent > 0 || team.lastActivity !== null ? 'onTrack' : 'notStarted'
}

// On schedule: every project the team has begun is. One it was given a moment
// ago says nothing yet (2027-01-02), or handing out a second project would set
// the class's number back to nobody. A team that has begun nothing isn't.
export function teamOnTrack(paces: readonly TeamPace[]): boolean {
  const begun = paces.filter((pace) => pace !== 'notStarted')
  return begun.length > 0 && begun.every((pace) => pace === 'onTrack')
}

// The class's summary as a spreadsheet: one row per team and active project,
// no names and nothing per person. `t` reads teacher.csv.
export function teamSummaryCsv(rows: readonly TeamSummaryRow[], t: (key: CsvColumn | 'yes' | 'no') => string): string {
  const cells = rows.map((r) => [
    r.team_no,
    r.members,
    r.has_project ? t('yes') : t('no'),
    r.project_title ?? null,
    r.start_date,
    r.deadline,
    r.task_count,
    r.percent,
    // The Tokyo day of the last activity (CLAUDE.md rule 9).
    r.last_activity ? tokyoToday(new Date(r.last_activity)) : null,
    r.checkins_this_round,
  ])
  return toCsv([CSV_COLUMNS.map((k) => t(k)), ...cells])
}
const CSV_COLUMNS = ['team', 'members', 'hasProject', 'projectTitle', 'start', 'deadline', 'tasks', 'percent', 'lastActivity', 'checkins'] as const
type CsvColumn = (typeof CSV_COLUMNS)[number]
