import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// These two never show anything: they only send people on.
const SENDS_ON = ['app/start/student/page.tsx', 'app/start/teacher/page.tsx']

const pages = readdirSync('app', { recursive: true, encoding: 'utf8' })
  .map((path) => `app/${path.replaceAll('\\', '/')}`)
  .filter((path) => path.endsWith('/page.tsx') && !SENDS_ON.includes(path))

describe('page titles', () => {
  it('finds the pages', () => {
    expect(pages.length).toBeGreaterThan(25)
  })

  it.each(pages)('%s has a title of its own', (path) => {
    const source = readFileSync(path, 'utf8')
    expect(source).toMatch(/export (async function|const) generateMetadata/)
    expect(source).toMatch(/pageTitle\('|\btitle\b/)
  })
})
