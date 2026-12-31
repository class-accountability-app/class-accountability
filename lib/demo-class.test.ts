import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { roundStartFor } from './checkin'
import { addDaysYmd, daysBetweenYmd, tokyoToday } from './date'
import {
  CHECKINS_SINCE,
  DEMO_FIRST_PROJECT,
  addMilestone,
  autoSplit,
  createTeam,
  deleteClassProject,
  demoClass,
  finishedRows,
  milestoneRows,
  moveStudent,
  postAnnouncement,
  projectReport,
  removeStudent,
  renameTeam,
  rosterRows,
  saveClassProject,
  setTeamSizeLimit,
  summaryRows,
  swapStudents,
  teamBoard,
  teamProjectRows,
  type DemoClass,
} from './demo-class'
import { groupRoster } from './organizer'
import { otherTeams, projectIdAt } from './teacher-board'
import { teamPace } from './team-summary'

const NOW = new Date('2026-12-31T20:00:00+09:00')
const TODAY = '2026-12-31'
const pace = (r: ReturnType<typeof summaryRows>[number], now = NOW) =>
  teamPace({ hasProject: r.has_project, percent: r.percent, startDate: r.start_date, deadline: r.deadline, lastActivity: r.last_activity }, now)

describe.each(['ja', 'en'] as const)('demoClass (%s)', (locale) => {
  const demo = demoClass(locale, NOW)

  // Whatever the day, also just after midnight and across a year.
  it.each([NOW, new Date('2027-02-28T00:01:00+09:00'), new Date('2027-04-01T09:00:00+09:00')])('shows two teams on track and one behind (%s)', (now) => {
    const rows = summaryRows(demoClass(locale, now), now)
    expect(rows.map((r) => [r.members, r.percent, pace(r, now), r.checkins_this_round])).toEqual([
      [5, 69, 'onTrack', 5],
      [4, 58, 'onTrack', 3],
      [4, 23, 'behind', 0],
    ])
    for (const r of rows) {
      expect(daysBetweenYmd(r.start_date!, tokyoToday(now))).toBe(21)
      expect(daysBetweenYmd(tokyoToday(now), r.deadline!)).toBe(14)
      expect(Date.parse(r.last_activity!)).toBeLessThanOrEqual(now.getTime())
    }
  })

  // The rules the real app follows, or the demo would show what it never can.
  it('follows the app’s rules', () => {
    for (const p of demo.projects) {
      const members = demo.teams.find((t) => t.id === p.teamId)!.members
      for (const t of p.tasks) {
        if (t.ownerId !== null) expect(members).toContain(t.ownerId)
        if (t.metric === 'status') expect([t.total, t.target, t.lastLoggedAt]).toEqual([0, null, null])
        // Done at its goal (0054), started once anything is logged (0073).
        else if (t.total >= t.target!) expect(t.status).toBe('done')
        else expect(t.status).toBe(t.total > 0 ? 'doing' : 'todo')
        expect(t.doneOn !== null).toBe(t.status === 'done')
        expect(t.lastLoggedAt !== null).toBe(t.total > 0)
      }
      const rounds = new Set<string>()
      for (const c of p.checkins) {
        const day = tokyoToday(new Date(c.createdAt))
        expect(Date.parse(c.createdAt)).toBeLessThanOrEqual(NOW.getTime())
        expect(Date.parse(c.createdAt)).toBeGreaterThan(Date.parse(CHECKINS_SINCE))
        expect(day >= p.startDate).toBe(true)
        // Once per round and person, with all of their tasks.
        const key = `${c.userId} ${roundStartFor(p.startDate, p.every, day)}`
        expect(rounds.has(key), key).toBe(false)
        rounds.add(key)
        expect(c.tasks.map((t) => t.title)).toEqual(p.tasks.filter((t) => t.ownerId === c.userId).map((t) => t.title))
        for (const s of c.tasks) expect(Number(s.total ?? 0)).toBeLessThanOrEqual(p.tasks.find((t) => t.title === s.title)!.total)
      }
      for (const l of p.links) expect(new URL(l.url).hostname).toBe('example.com')
    }
  })

  it('answers in the shapes the screens read', () => {
    const { unassigned, teams } = groupRoster(rosterRows(demo))
    expect([unassigned.length, teams.map((t) => t.members.length)]).toEqual([2, [5, 4, 4]])
    const boards = teamProjectRows(demo)
    // The n-th line of a team in the summary is the n-th here.
    expect(summaryRows(demo, NOW).map((r) => projectIdAt(boards, r.team_no, 0))).toEqual(['mikan', 'aozora', 'kodama'])
    expect(otherTeams(boards, boards[0])).toHaveLength(3)
    expect(finishedRows(demo).map((f) => f.project_id)).toEqual(['mikan-interviews'])
    expect(milestoneRows(demo, NOW).map((m) => [m.teams, m.reached])).toEqual([[3, 2], [3, 0]])

    const board = teamBoard(demo, DEMO_FIRST_PROJECT)!
    expect(board.team.members).toEqual([...board.team.members].sort())
    expect(board.checkins.map((c) => c.created_at)).toEqual(board.checkins.map((c) => c.created_at).sort().reverse())
    const report = projectReport(demo, 'mikan-interviews', NOW)!
    expect(report.finished_at).not.toBeNull()
    expect(report.members.reduce((a, m) => a + m.checkins, 0)).toBe(report.checkins_total)
    expect(report.meetings_held).toHaveLength(1)
    // A meeting still to come hasn't been held.
    expect(projectReport(demo, 'mikan', NOW)!.meetings_held).toHaveLength(1)
    expect(teamBoard(demo, 'nothing')).toBeNull()
  })
})

it('hides check-ins from before the day the database does', () => {
  const sql = readFileSync('supabase/migrations/0046_teacher_board.sql', 'utf8')
  const since = /select timestamptz '([^']+)'/.exec(sql)![1]
  expect(Date.parse(CHECKINS_SINCE)).toBe(Date.parse(since.replace(' ', 'T').replace(/\+09$/, '+09:00')))
})

describe('the tools of the demo', () => {
  const demo = demoClass('en', NOW)
  const members = (c: DemoClass) => c.teams.map((t) => t.members.length)
  const owners = (c: DemoClass, id: string) => c.projects.find((p) => p.id === id)!.tasks.map((t) => t.ownerId)

  it('moves a student: their tasks lose the owner, the numbers and check-ins stay', () => {
    const { next, error } = moveStudent(demo, 'minami', 'team-aozora', NOW)
    expect(error).toBeNull()
    expect(members(next)).toEqual([4, 5, 4])
    expect(owners(next, 'mikan')).not.toContain('minami')
    expect(owners(next, 'mikan-interviews')).not.toContain('minami')
    expect(teamBoard(next, 'mikan')!.tasks[2]).toMatchObject({ owner: null, total: 54 })
    expect(teamBoard(next, 'mikan')!.checkins.some((c) => c.name === 'Minami')).toBe(true)
    // The class itself wasn't touched.
    expect(members(demo)).toEqual([5, 4, 4])
  })

  it('refuses a full team, but swaps between full ones', () => {
    const { next } = setTeamSizeLimit(demo, 4)
    expect(members(next)).toEqual([5, 4, 4])
    expect(moveStudent(next, 'kaede', 'team-aozora', NOW)).toEqual({ next, error: 'podFull' })
    const swapped = swapStudents(next, 'yui', 'riku', NOW).next
    expect([swapped.teams[1].members.includes('riku'), swapped.teams[2].members.includes('yui')]).toEqual([true, true])
    expect(swapStudents(next, 'yui', 'ken', NOW).error).toBe('teamSetupInvalid')
  })

  it('gives a new team the class’s projects, without owners', () => {
    const { next } = createTeam(demo, ' Peas ', ['kaede', 'itsuki'], NOW)
    expect(next.teams[3]).toMatchObject({ name: 'Peas', members: ['kaede', 'itsuki'] })
    const row = summaryRows(next, NOW)[3]
    expect([row.project_title, row.start_date, row.deadline, row.percent, pace(row)]).toEqual(['Final presentation', TODAY, addDaysYmd(TODAY, 14), 0, 'notStarted'])
    const copy = next.projects.at(-1)!
    expect(copy.tasks.every((t) => t.ownerId === null && t.status === 'todo')).toBe(true)
    // Counted back from the deadline, never before today.
    expect(copy.tasks.map((t) => t.due)).toEqual([0, 0, 2, 7, 9, 9, 12].map((n) => addDaysYmd(TODAY, n)))
    expect(projectReport(next, copy.id, NOW)!.tasks).toHaveLength(7)
  })

  it('splits who is left, and a team without members is gone', () => {
    const split = autoSplit(demo, 2, NOW).next
    expect(members(split)).toEqual([5, 4, 4, 2])
    const id = split.teams[3].id
    const one = moveStudent(split, 'kaede', null, NOW).next
    const none = moveStudent(one, 'itsuki', null, NOW).next
    expect(none.teams.some((t) => t.id === id)).toBe(false)
    expect(none.projects.some((p) => p.teamId === id)).toBe(false)
  })

  it('takes a student out of the class', () => {
    const { next } = removeStudent(demo, 'sora')
    expect(next.students).not.toContain('sora')
    expect(members(next)).toEqual([4, 4, 4])
    expect(rosterRows(next).some((r) => r.user_id === 'sora')).toBe(false)
  })

  it('gives a new class project to every team, and leaves their copies when it goes', () => {
    const value = { title: 'Report', deadline: addDaysYmd(TODAY, 40), every: 4, tasks: [{ title: 'Outline', metric: 'status' as const }] }
    const added = saveClassProject(demo, null, value, NOW).next
    expect(summaryRows(added, NOW).map((r) => r.team_no)).toEqual([1, 1, 2, 2, 3, 3])
    const id = added.classProjects[1].id
    // A change is for new teams only.
    expect(saveClassProject(added, id, { ...value, title: 'Essay' }, NOW).next.projects).toEqual(added.projects)
    const gone = deleteClassProject(added, id).next
    expect(gone.classProjects).toHaveLength(1)
    expect(gone.projects).toHaveLength(added.projects.length)
  })

  it('checks names, announcements and goals like the app', () => {
    expect(renameTeam(demo, 'team-mikan', 'x'.repeat(31)).error).toBe('teamNameTooLong')
    expect(renameTeam(demo, 'team-mikan', ' ').next.teams[0].name).toBeNull()
    expect(postAnnouncement(demo, ' ', NOW).error).toBe('announcementRequired')
    let c = demo
    for (let i = 0; i < 10; i++) c = postAnnouncement(c, `News ${i}`, NOW).next
    expect(c.announcements[0].body).toBe('News 9')
    expect(postAnnouncement(c, 'One more', NOW).error).toBe('announcementDailyLimit')
    expect(addMilestone(demo, 'Draft', TODAY, 0).error).toBe('milestoneInvalid')
    expect(milestoneRows(addMilestone(demo, 'Draft', TODAY, 20).next, NOW)[0]).toMatchObject({ title: 'Draft', reached: 3 })
  })
})

// A tool that imports a server action itself would really send something from
// the public demo.
it('has every tool take its actions from useTeacherActions()', () => {
  const dir = 'components/teacher'
  const files = readdirSync(dir).filter((f) => f.endsWith('.tsx') && f !== 'teacher-actions.tsx')
  expect(files.length).toBeGreaterThan(10)
  for (const f of files) expect(readFileSync(`${dir}/${f}`, 'utf8'), f).not.toMatch(/^import (?!type)[^;]*?from '[^']*(?<!\/teacher)-actions'/m)
})
