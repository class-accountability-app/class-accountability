import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import ja from '@/messages/ja.json'
import { DEMO_ONLY, SERVER_ONLY, clientMessages, demoMessages } from './client-messages'

const USE_CLIENT = /^(\s*\/\/.*\n)*\s*['"]use client['"]/
const USE_SERVER = /^(\s*\/\/.*\n)*\s*['"]use server['"]/
const code = new Map<string, string>()
function read(file: string): string {
  if (!code.has(file)) code.set(file, readFileSync(file, 'utf8'))
  return code.get(file)!
}
const clean = (path: string) => path.replaceAll('\\', '/')

// The file an import means, or null for a package.
function target(from: string, spec: string): string | null {
  const base = spec.startsWith('@/') ? spec.slice(2) : spec.startsWith('.') ? clean(join(dirname(from), spec)) : null
  if (base === null) return null
  return [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find((file) => existsSync(file)) ?? null
}

// Everything that runs in the browser when `entry` does. A server action is
// only called from there.
function reached(entry: string): Set<string> {
  const seen = new Set([entry])
  for (const file of seen) {
    if (USE_SERVER.test(read(file))) continue
    for (const [, from, dynamic] of read(file).matchAll(/(?:import|export)\s+(?!type\b)[^'"]*?from\s+'([^']+)'|import\('([^']+)'\)/g)) {
      const next = target(file, from ?? dynamic)
      if (next) seen.add(next)
    }
  }
  return seen
}

function groupsIn(files: Iterable<string>): Set<string> {
  const groups = new Set<string>()
  for (const file of files) {
    if (USE_SERVER.test(read(file))) continue
    for (const [, inside] of read(file).matchAll(/useTranslations\(([^)]*)\)/g)) {
      const names = [...inside.matchAll(/'([^']+)'/g)].map((m) => m[1])
      // One without a name could read anything.
      expect(names, `${file}: useTranslations(${inside})`).not.toEqual([])
      for (const name of names) groups.add(name.split('.')[0])
    }
  }
  return groups
}

const entries = ['app', 'components'].flatMap((dir) =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\./.test(file))
    .map((file) => clean(join(dir, file)))
    .filter((file) => USE_CLIENT.test(read(file)))
)
const isDemo = (file: string) => file.startsWith('components/teacher/demo/')

describe('the texts a page is sent with', () => {
  it('have everything the browser writes', () => {
    expect(entries.length).toBeGreaterThan(50)
    const sent = new Set(Object.keys(clientMessages(ja)))
    const inBrowser = groupsIn(new Set(entries.filter((file) => !isDemo(file)).flatMap((file) => [...reached(file)])))
    expect([...inBrowser].filter((group) => !sent.has(group))).toEqual([])
  })

  it('and the demo’s, everything it draws', () => {
    const sent = new Set(Object.keys(demoMessages(ja)))
    const inDemo = groupsIn(new Set(entries.filter(isDemo).flatMap((file) => [...reached(file)])))
    expect([...inDemo].filter((group) => !sent.has(group))).toEqual([])
    expect([...DEMO_ONLY].filter((group) => !inDemo.has(group))).toEqual([])
  })

  it('name only groups there are, and save about a third', () => {
    for (const group of [...SERVER_ONLY, ...DEMO_ONLY]) expect(Object.keys(ja)).toContain(group)
    const size = (messages: object) => new TextEncoder().encode(JSON.stringify(messages)).length
    expect(size(clientMessages(ja)) / size(ja)).toBeLessThan(0.67)
  })
})
