import { describe, expect, it } from 'vitest'
import { daysBetweenYmd, tokyoToday } from './date'
import { demoBoard } from './demo-board'
import { projectPercent } from './project-stats'
import { teamPace } from './team-summary'

const NOW = new Date('2026-12-31T20:00:00+09:00')

describe.each(['ja', 'en'] as const)('demoBoard (%s)', (locale) => {
  const board = demoBoard(locale, NOW)

  it('is under way today, whatever today is', () => {
    for (const now of [NOW, new Date('2027-02-28T00:30:00+09:00')]) {
      const { project } = demoBoard(locale, now)
      expect(daysBetweenYmd(project.start_date, tokyoToday(now))).toBe(21)
      expect(daysBetweenYmd(tokyoToday(now), project.deadline!)).toBe(14)
    }
  })

  it('shows a team that is on track but not finished', () => {
    const percent = projectPercent(
      board.tasks.map((t, i) => ({
        id: String(i),
        ownerId: t.owner,
        metric: t.metric,
        targetAmount: t.target_amount === null ? null : Number(t.target_amount),
        status: t.status,
        total: Number(t.total ?? 0),
        due: t.due,
      })),
    )
    expect(percent).toBe(54)
    expect(
      teamPace({ hasProject: true, percent, startDate: board.project.start_date, deadline: board.project.deadline, lastActivity: NOW.toISOString() }, NOW),
    ).toBe('onTrack')
  })

  it('names only its own members', () => {
    const names = [...board.tasks.map((t) => t.owner), ...board.checkins.map((c) => c.name)].filter((n) => n !== null)
    for (const name of names) expect(board.team.members).toContain(name)
  })

  // The same rules the real board follows, or the demo would show something
  // the app never can.
  it('follows the app’s rules', () => {
    for (const t of board.tasks) {
      if (t.metric === 'status') expect([t.total, t.last_logged_at]).toEqual([null, null])
      else if (Number(t.total) >= Number(t.target_amount)) expect(t.status).toBe('done')
      else expect(t.status).not.toBe('done')
    }
    const times = board.checkins.map((c) => c.created_at)
    expect(times).toEqual([...times].sort().reverse())
    for (const c of board.checkins) {
      expect(new Date(c.created_at).getTime()).toBeLessThan(NOW.getTime())
      for (const s of c.tasks) {
        const now = board.tasks.find((t) => t.title === s.title)
        expect(Number(s.total)).toBeLessThanOrEqual(Number(now?.total))
      }
    }
  })

  it('links only to example.com', () => {
    for (const l of board.links) expect(new URL(l.url).hostname).toBe('example.com')
  })
})
