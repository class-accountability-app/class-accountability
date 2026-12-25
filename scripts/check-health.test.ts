import { describe, expect, it } from 'vitest'
import { BACKGROUND_CHECKS, backgroundResults, healthReport } from '@/lib/health'
import { CHECKS, nextStep, problemIn, titleFor } from './check-health.mjs'

describe('problemIn', () => {
  it('finds nothing wrong in a healthy answer', () => {
    expect(problemIn({ httpStatus: 200, json: healthReport({ database: true }) })).toBeNull()
  })

  it('names the check that fails', () => {
    expect(problemIn({ httpStatus: 503, json: healthReport({ database: false }) })).toBe('Failing: Database')
    const json = healthReport({ database: true, jobs: true, functions: true, google: false, push: false })
    expect(problemIn({ httpStatus: 503, json })).toBe('Failing: Google counting, Push notifications')
  })

  it('never repeats words from the answer', () => {
    const json = { status: 'failing', checks: { '@someone <b>hi</b>': 'failing' } }
    expect(problemIn({ httpStatus: 503, json })).toBe('The health check is failing')
  })

  it('counts no answer, an error page and a redirect as a problem', () => {
    expect(problemIn(null)).toBe('The site does not answer')
    expect(problemIn({ httpStatus: 500, json: null })).toBe('The site answers with an error (HTTP 500)')
    expect(problemIn({ httpStatus: 307, json: null })).toBe('The site answers with an error (HTTP 307)')
    // A 200 that isn't our answer (a parked domain, a login page).
    expect(problemIn({ httpStatus: 200, json: null })).toBe('The site answers with an error (HTTP 200)')
  })

  it('has words for every check the page can report', () => {
    const cannotTell = Object.keys(backgroundResults(null, { code: '42501' }))
    expect(Object.keys(CHECKS)).toEqual(['database', ...BACKGROUND_CHECKS, ...cannotTell])
  })
})

describe('nextStep', () => {
  const alert = { number: 12, title: titleFor('Failing: Database') }

  it('opens one alert, waits while it is open, and closes it after', () => {
    expect(nextStep('Failing: Database', null)).toBe('open')
    expect(nextStep('Failing: Database', alert)).toBe('wait')
    expect(nextStep(null, alert)).toBe('close')
    expect(nextStep(null, null)).toBe('nothing')
  })

  it('says so when something else breaks while the alert is open', () => {
    expect(nextStep('Failing: Database, Push notifications', alert)).toBe('update')
  })
})
