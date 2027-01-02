import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'

// The real service worker, with a stand-in for the browser: what a push becomes
// and which page a tap opens.
const ORIGIN = 'https://www.study-pods.org'
const classId = '00000000-0000-4000-8000-0000000000c1'
const projectId = '00000000-0000-4000-8000-0000000000b1'
const board = `/classes/${classId}/project`

async function tap(payload: unknown) {
  const on: Record<string, (event: unknown) => void> = {}
  let shown: { tag: string; data: unknown } | null = null
  let opened = ''
  let work: Promise<unknown> = Promise.resolve()
  const self = {
    location: { origin: ORIGIN },
    addEventListener: (name: string, run: (event: unknown) => void) => (on[name] = run),
    registration: {
      showNotification: async (_title: string, options: { tag: string; data: unknown }) => {
        shown = options
      },
    },
    clients: { matchAll: async () => [], openWindow: async (url: string) => void (opened = url) },
  }
  runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, URL })
  const waitUntil = (p: Promise<unknown>) => (work = p)
  on.push({ data: { json: () => payload }, waitUntil })
  await work
  on.notificationclick({ notification: { close: () => undefined, data: structuredClone(shown!.data) }, waitUntil })
  await work
  return opened.replace(ORIGIN, '')
}

describe('a tap on a notification', () => {
  it('opens the project it is about (0078)', async () => {
    expect(await tap({ title: 'x', body: 'y', kind: 'task_given', path: board, project: projectId })).toBe(`${board}/open/${projectId}`)
  })

  it('opens the page alone when there is no one project', async () => {
    expect(await tap({ kind: 'morning', path: board })).toBe(board)
    expect(await tap({ kind: 'morning', path: '/' })).toBe('/')
    expect(await tap({ kind: 'nudge' })).toBe('/nudges')
  })

  it('adds the project to a board only', async () => {
    const meeting = `${board}/meetings/${projectId}`
    expect(await tap({ kind: 'meeting_fixed', path: meeting, project: projectId })).toBe(meeting)
    expect(await tap({ kind: 'morning', path: '/', project: projectId })).toBe('/')
  })

  it('never leaves the list of pages', async () => {
    expect(await tap({ path: 'https://example.com/', project: projectId })).toBe('/nudges')
    expect(await tap({ path: '/settings/delete-account' })).toBe('/nudges')
    for (const project of ['../../settings', `${projectId}/..`, 7, null]) {
      expect(await tap({ path: board, project })).toBe(board)
    }
    expect(await tap(null)).toBe('/nudges')
  })
})
