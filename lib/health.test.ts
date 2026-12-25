import { describe, expect, it } from 'vitest'
import { backgroundResults, healthReport } from './health'

describe('healthReport', () => {
  it('is ok when every check passed', () => {
    expect(healthReport({ database: true, push: true })).toEqual({
      status: 'ok',
      checks: { database: 'ok', push: 'ok' },
    })
  })

  it('is failing when one check failed, and says which', () => {
    expect(healthReport({ database: true, push: false })).toEqual({
      status: 'failing',
      checks: { database: 'ok', push: 'failing' },
    })
  })

  it('is failing when nothing was checked', () => {
    expect(healthReport({}).status).toBe('failing')
  })
})

describe('backgroundResults', () => {
  const fine = { jobs: true, functions: true, google: true, push: true }

  it('passes on the four answers, and nothing else', () => {
    expect(backgroundResults({ ...fine, google: false, users: 12 }, null)).toEqual({ ...fine, google: false })
  })

  it('counts a missing or odd answer as failing', () => {
    expect(backgroundResults({ jobs: true, functions: 'yes', google: null }, null)).toEqual({
      jobs: true,
      functions: false,
      google: false,
      push: false,
    })
  })

  it('has nothing to say before 0068 is applied', () => {
    expect(backgroundResults(null, { code: 'PGRST202' })).toEqual({})
  })

  it('says so when it can’t tell', () => {
    expect(backgroundResults(null, { code: '42501' })).toEqual({ background: false })
    expect(backgroundResults(null, null)).toEqual({ background: false })
  })
})
