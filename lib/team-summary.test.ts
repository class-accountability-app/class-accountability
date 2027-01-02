import { describe, expect, it } from 'vitest'
import { expectedPercent, teamOnTrack, teamPace } from './team-summary'

// 2026-10-30 10:00 JST
const now = new Date('2026-10-30T01:00:00Z')

describe('expectedPercent', () => {
  it('is the share of Tokyo days passed between start and deadline', () => {
    expect(expectedPercent('2026-10-20', '2026-11-09', now)).toBe(50)
    expect(expectedPercent('2026-10-30', '2026-11-30', now)).toBe(0)
    expect(expectedPercent('2026-10-01', '2026-10-20', now)).toBe(100)
  })

  it('is null without a deadline and 100 for a same-day deadline', () => {
    expect(expectedPercent('2026-10-01', null, now)).toBeNull()
    expect(expectedPercent('2026-10-30', '2026-10-30', now)).toBe(100)
  })
})

describe('teamPace', () => {
  const base = { hasProject: true, startDate: '2026-10-20', deadline: '2026-11-09', lastActivity: '2026-10-29T01:00:00Z' }

  it('is notStarted without a project', () => {
    expect(teamPace({ hasProject: false, percent: 0, startDate: null, deadline: null, lastActivity: null }, now)).toBe('notStarted')
  })

  it('allows 10 points below the expected pace', () => {
    expect(teamPace({ ...base, percent: 40 }, now)).toBe('onTrack')
    expect(teamPace({ ...base, percent: 39 }, now)).toBe('behind')
  })

  it('has no pace to miss without a deadline: onTrack once anything is under way', () => {
    expect(teamPace({ ...base, deadline: null, percent: 0 }, now)).toBe('onTrack')
    expect(teamPace({ ...base, deadline: null, percent: 20, lastActivity: null }, now)).toBe('onTrack')
  })

  it('is notStarted at 0% with nothing logged, and behind once that is late', () => {
    const idle = { ...base, percent: 0, lastActivity: null }
    expect(teamPace({ ...idle, deadline: null }, now)).toBe('notStarted')
    expect(teamPace({ ...idle, startDate: '2026-10-30' }, now)).toBe('notStarted')
    expect(teamPace(idle, now)).toBe('behind')
  })
})

describe('teamOnTrack', () => {
  it('goes by the projects a team has begun', () => {
    expect(teamOnTrack(['onTrack'])).toBe(true)
    expect(teamOnTrack(['onTrack', 'behind'])).toBe(false)
    // The teacher has just given everyone a second project.
    expect(teamOnTrack(['onTrack', 'notStarted'])).toBe(true)
    expect(teamOnTrack(['behind', 'notStarted'])).toBe(false)
    expect(teamOnTrack(['notStarted'])).toBe(false)
    expect(teamOnTrack([])).toBe(false)
  })
})
