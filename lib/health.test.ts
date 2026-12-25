import { describe, expect, it } from 'vitest'
import { healthReport } from './health'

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
