import { describe, expect, it } from 'vitest'
import { reportCounts, taskOutcome } from './project-report'

const asOf = '2026-12-20'

describe('project report outcomes', () => {
  it('a finished task is done when it was on time, had no due date or no recorded day', () => {
    expect(taskOutcome({ finished: true, due: '2026-12-20', doneOn: '2026-12-20' }, asOf)).toBe('done')
    expect(taskOutcome({ finished: true, due: null, doneOn: '2026-12-25' }, asOf)).toBe('done')
    expect(taskOutcome({ finished: true, due: '2026-12-01', doneOn: null }, asOf)).toBe('done')
  })
  it('a task finished after its due date is done late', () => {
    expect(taskOutcome({ finished: true, due: '2026-12-01', doneOn: '2026-12-02' }, asOf)).toBe('doneLate')
  })
  it('an unfinished task is overdue only once its due date is before the report day', () => {
    expect(taskOutcome({ finished: false, due: '2026-12-19', doneOn: null }, asOf)).toBe('overdue')
    expect(taskOutcome({ finished: false, due: '2026-12-20', doneOn: null }, asOf)).toBe('open')
    expect(taskOutcome({ finished: false, due: null, doneOn: null }, asOf)).toBe('open')
  })
  it('counts every outcome', () => {
    expect(
      reportCounts(
        [
          { finished: true, due: null, doneOn: null },
          { finished: true, due: '2026-12-01', doneOn: '2026-12-03' },
          { finished: false, due: '2026-12-01', doneOn: null },
          { finished: false, due: '2027-01-10', doneOn: null },
          { finished: false, due: null, doneOn: null },
        ],
        asOf,
      ),
    ).toEqual({ total: 5, done: 1, doneLate: 1, overdue: 1, open: 2 })
    expect(reportCounts([], asOf)).toEqual({ total: 0, done: 0, doneLate: 0, overdue: 0, open: 0 })
  })
})
