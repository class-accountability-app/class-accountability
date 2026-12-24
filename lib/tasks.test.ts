import { describe, expect, it } from 'vitest'
import { checkTask, isTaskMetric, isTaskStatus, TITLE_MAX, UNIT_MAX, type TaskInput, parseDueDay, parseWholeAmount, statusAfterCorrection } from './tasks'

const base: TaskInput = { title: 'Slides', metric: 'count', unit: 'slides', targetAmount: 12, inputMode: 'manual' }

describe('checkTask', () => {
  it('trims the title and unit', () => {
    const r = checkTask({ ...base, title: '  Slides  ', unit: ' slides ' })
    expect(r).toEqual({
      ok: true,
      value: { title: 'Slides', metric: 'count', unit: 'slides', targetAmount: 12, inputMode: 'manual' },
    })
  })

  it('needs a title, at most TITLE_MAX code points', () => {
    expect(checkTask({ ...base, title: '   ' })).toEqual({ ok: false, problem: 'titleRequired' })
    expect(checkTask({ ...base, title: 'あ'.repeat(TITLE_MAX) }).ok).toBe(true)
    expect(checkTask({ ...base, title: 'あ'.repeat(TITLE_MAX + 1) })).toEqual({ ok: false, problem: 'titleTooLong' })
  })

  it('counts an emoji as one code point, like the database', () => {
    expect(checkTask({ ...base, title: '😀'.repeat(TITLE_MAX) }).ok).toBe(true)
  })

  it('a count task needs a unit within UNIT_MAX', () => {
    expect(checkTask({ ...base, unit: ' ' })).toEqual({ ok: false, problem: 'unitRequired' })
    expect(checkTask({ ...base, unit: 'x'.repeat(UNIT_MAX + 1) })).toEqual({ ok: false, problem: 'unitTooLong' })
  })

  it('drops the unit and goal of a status task', () => {
    const r = checkTask({ title: 'Book room', metric: 'status', unit: 'junk', targetAmount: 5, inputMode: 'manual' })
    expect(r).toEqual({
      ok: true,
      value: { title: 'Book room', metric: 'status', unit: null, targetAmount: null, inputMode: 'manual' },
    })
  })

  it('a characters task has no unit', () => {
    const r = checkTask({ title: 'Essay', metric: 'characters', unit: 'junk', targetAmount: 2000, inputMode: 'document' })
    expect(r).toEqual({
      ok: true,
      value: { title: 'Essay', metric: 'characters', unit: null, targetAmount: 2000, inputMode: 'document' },
    })
  })

  it('the goal is optional but must be positive and finite', () => {
    expect(checkTask({ ...base, targetAmount: null }).ok).toBe(true)
    for (const bad of [0, -1, NaN, Infinity]) {
      expect(checkTask({ ...base, targetAmount: bad })).toEqual({ ok: false, problem: 'amountInvalid' })
    }
  })

  it('writing in Study Pods needs the characters metric', () => {
    expect(checkTask({ ...base, inputMode: 'document' })).toEqual({ ok: false, problem: 'documentNeedsCharacters' })
  })
})

describe('type guards', () => {
  it('accept only known values', () => {
    expect(isTaskMetric('count')).toBe(true)
    expect(isTaskMetric('hours')).toBe(false)
    expect(isTaskMetric(undefined)).toBe(false)
    expect(isTaskStatus('doing')).toBe(true)
    expect(isTaskStatus('Done')).toBe(false)
  })
})

describe('parseWholeAmount', () => {
  it('reads plain, full-width and comma-separated whole numbers', () => {
    expect(parseWholeAmount('6')).toBe(6)
    expect(parseWholeAmount('２４００')).toBe(2400)
    expect(parseWholeAmount(' 2,400 ')).toBe(2400)
  })

  it('refuses zero, negatives, decimals and anything else', () => {
    for (const raw of ['', '0', '-3', '1.5', '1e3', 'abc', '99999999999999999999']) {
      expect(parseWholeAmount(raw)).toBeNull()
    }
  })
})

describe('statusAfterCorrection', () => {
  const at = (total: number, target: number | null = 10) => ({ total, target })

  it('reopens a task that a typo had finished', () => {
    expect(statusAfterCorrection('done', at(1000), at(4))).toBe('doing')
  })
  it('finishes a task when the correction reaches the goal', () => {
    expect(statusAfterCorrection('doing', at(1), at(10))).toBe('done')
  })
  it('follows a moved goal both ways', () => {
    expect(statusAfterCorrection('done', at(10, 10), at(10, 20))).toBe('doing')
    expect(statusAfterCorrection('doing', at(10, 20), at(10, 10))).toBe('done')
  })
  it('reopens when the goal is taken away', () => {
    expect(statusAfterCorrection('done', at(10, 10), at(10, null))).toBe('doing')
  })
  it('leaves a task someone marked done below its goal', () => {
    expect(statusAfterCorrection('done', at(6), at(5))).toBe('done')
  })
  it('leaves everything else alone', () => {
    expect(statusAfterCorrection('doing', at(3), at(5))).toBe('doing')
    expect(statusAfterCorrection('done', at(12), at(11))).toBe('done')
    expect(statusAfterCorrection('todo', at(3, null), at(0, null))).toBe('todo')
    // Reopened by hand above the goal: stays open.
    expect(statusAfterCorrection('doing', at(12), at(11))).toBe('doing')
  })
})

describe('parseDueDay', () => {
  it('takes a day or none', () => {
    expect(parseDueDay('2026-12-31')).toBe('2026-12-31')
    expect(parseDueDay('  ')).toBeNull()
  })
  it('refuses what is not a day', () => {
    for (const raw of ['2026-02-30', '2026-13-01', '31/12/2026', 'soon', '2026-1-1']) {
      expect(parseDueDay(raw)).toBeUndefined()
    }
  })
})
