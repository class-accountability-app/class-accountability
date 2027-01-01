import { describe, expect, it } from 'vitest'
import { homeProjects } from './home-project'

const today = '2027-01-02'
const none = new Map<string, string>()
const row = (classId: string, id: string, deadline: string | null, created_at = '2026-10-01T00:00:00Z') => ({ classId, id, deadline, created_at })

describe('homeProjects', () => {
  it('has nothing to show without a project, so Home stays as it is', () => {
    expect(homeProjects([], none, today)).toEqual({ classId: null, others: [] })
  })

  it('shows the only project, with no others', () => {
    expect(homeProjects([row('k', 'p', null)], none, today)).toEqual({ classId: 'k', others: [] })
  })

  it('puts last semester’s unfinished project behind the current ones', () => {
    const rows = [row('old', 'o', '2026-12-20'), row('open', 'n', null), row('soon', 's', '2027-01-05'), row('later', 'l', '2027-02-01')]
    const { classId, others } = homeProjects(rows, none, today)
    expect(classId).toBe('soon')
    expect(others.map((p) => p.classId)).toEqual(['later', 'open', 'old'])
    // It is still shown when it is all there is.
    expect(homeProjects(rows.slice(0, 1), none, today).classId).toBe('old')
  })

  it('links each other class once, to the project its board opens', () => {
    const rows = [row('home', 'h', '2027-01-03'), row('b', 'first', '2027-01-10'), row('b', 'second', '2027-01-20')]
    expect(homeProjects(rows, none, today).others.map((p) => p.id)).toEqual(['first'])
    expect(homeProjects(rows, new Map([['b', 'second']]), today).others.map((p) => p.id)).toEqual(['second'])
    // Chosen once and finished since: back to the first.
    expect(homeProjects(rows, new Map([['b', 'gone']]), today).others.map((p) => p.id)).toEqual(['first'])
  })

  it('stays with a class when a past project is chosen there', () => {
    const rows = [row('a', 'past', '2026-12-20'), row('a', 'now', '2027-01-05'), row('b', 'next', '2027-01-09')]
    expect(homeProjects(rows, new Map([['a', 'past']]), today).classId).toBe('a')
  })
})
