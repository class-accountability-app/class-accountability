import { describe, expect, it } from 'vitest'
import { FRESH_MS, createKeptPages, isKeptPage } from './kept-pages'

const CLASS = '/classes/0f8fad5b-d9cb-469f-a165-70867728950e'

describe('isKeptPage', () => {
  it('is a page a tab can open', () => {
    for (const path of ['/', '/nudges', '/settings', '/classes', CLASS, `${CLASS}/project`]) expect(isKeptPage(path)).toBe(true)
    for (const path of ['/login', '/classes/new', `${CLASS}/project/tasks/new`, '/settings/delete-account']) expect(isKeptPage(path)).toBe(false)
  })
})

describe('createKeptPages', () => {
  it('loads a page again once it may be older than 30 seconds', () => {
    const kept = createKeptPages()
    expect(kept.opened('/', 0)).toBe(false)
    expect(kept.opened('/settings', FRESH_MS)).toBe(false)
    // Settings was loaded ahead with the first page, not when it was opened.
    expect(kept.opened('/settings', FRESH_MS + 1)).toBe(true)
  })

  it('starts over for every page after loading one again', () => {
    const kept = createKeptPages()
    kept.opened('/', 0)
    expect(kept.opened('/nudges', 60_000)).toBe(true)
    expect(kept.opened('/', 70_000)).toBe(false)
    expect(kept.opened('/', 95_000)).toBe(true)
  })

  it('leaves other pages alone', () => {
    const kept = createKeptPages()
    kept.opened('/', 0)
    expect(kept.opened(`${CLASS}/project/tasks/new`, 600_000)).toBe(false)
  })
})
