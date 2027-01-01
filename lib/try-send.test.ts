import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { redirect } from 'next/navigation'
import { UnrecognizedActionError } from 'next/dist/client/components/unrecognized-action-error'
import { describe, expect, it } from 'vitest'
import { SIGNED_OUT } from './login-ended'
import { trySend } from './try-send'

describe('trySend', () => {
  it('passes on what the server answered', async () => {
    expect(await trySend(Promise.resolve({ error: null, team: 3 }))).toEqual({ error: null, team: 3 })
  })

  it('turns a lost connection into an error the form can show', async () => {
    expect(await trySend(Promise.reject(new TypeError('Failed to fetch')))).toEqual({ error: 'sendFailed' })
  })

  it('knows a page from before the last release', async () => {
    expect(await trySend(Promise.reject(new UnrecognizedActionError('not found')))).toEqual({ error: 'newVersion' })
  })

  it('knows when the login has ended', async () => {
    expect(await trySend(Promise.reject(new Error(SIGNED_OUT)))).toEqual({ error: 'signedOut' })
  })

  it('leaves a redirect to Next', async () => {
    const goes = async () => redirect('/classes')
    await expect(trySend(goes())).rejects.toThrow('NEXT_REDIRECT')
  })
})

// A server action called without trySend() replaces the whole page with the
// error page when the connection is lost, and what was typed is gone.
describe('every call to the server from the browser goes through trySend()', () => {
  // These answer a lost connection themselves.
  const OWN_WAY: Record<string, string> = {
    'app/classes/[classId]/project/task-log.tsx': 'keeps the entry on this device',
    'components/offline-log-sync.tsx': 'tries again later',
    'app/classes/[classId]/project/tasks/[taskId]/write/use-autosave.ts': 'keeps a draft and tries again',
    'components/push.tsx': 'every call is inside a try',
    'components/teacher/teacher-actions.tsx': 'only hands the actions on',
    'components/use-sent-form.ts': 'the plain form post, before the JavaScript is there',
    'components/locale-form.tsx': 'the plain form post, before the JavaScript is there',
  }
  // Quiet ones: nobody pressed a button, and a miss is caught on the spot.
  const QUIET = /\b(requestGoogleSync\(\)\s*\.then|currentDocument\(taskId\)\.catch)/g

  const files = ['app', 'components'].flatMap((dir) =>
    readdirSync(dir, { recursive: true, encoding: 'utf8' })
      .filter((f) => /\.tsx?$/.test(f))
      .map((f) => join(dir, f).replaceAll('\\', '/'))
  )
  const inBrowser = files
    .map((file) => ({ file, code: readFileSync(file, 'utf8') }))
    .filter(({ code }) => /^['"]use client['"]/.test(code.trimStart()))

  // The server actions a file uses: imported from an actions file, or taken
  // from useTeacherActions().
  function actionsIn(code: string): string[] {
    const lists = [
      ...code.matchAll(/^import \{([^}]*)\} from '[^']*actions'/gm),
      ...code.matchAll(/const \{([^}]*)\} = useTeacherActions\(\)/g),
    ]
    return lists
      .flatMap((m) => m[1].split(','))
      .map((name) => name.trim())
      .filter((name) => /^[a-z]\w*$/.test(name) && !['refresh', 'useTeacherActions'].includes(name))
  }

  function loose(code: string): string[] {
    const names = actionsIn(code)
    const body = code.replace(QUIET, '')
    const found = names.flatMap((name) =>
      // `trySend(name(`, or a `() => name(` handed to a function that sends it.
      [...body.matchAll(new RegExp(`(?<!trySend\\()(?<!=> )\\b${name}\\(`, 'g'))].map(() => name)
    )
    // The function that was handed one.
    return [...found, ...[...body.matchAll(/await (action|onDelete)\(/g)].map((m) => m[1])]
  }

  it('finds the calls it is looking for', () => {
    const using = inBrowser.filter(({ code }) => actionsIn(code).length > 0)
    expect(using.length).toBeGreaterThan(45)
    expect(loose("import { addTask } from './actions'\nconst r = await addTask(1)")).toEqual(['addTask'])
    expect(loose("import { addTask } from './actions'\nconst r = await trySend(addTask(1))")).toEqual([])
    expect(loose('const r = await action()')).toEqual(['action'])
  })

  it('every one is inside trySend()', () => {
    const missed = inBrowser
      .filter(({ file }) => !(file in OWN_WAY))
      .flatMap(({ file, code }) => [...loose(code), ...(code.includes('useActionState') ? ['useActionState'] : [])].map((name) => `${file}: ${name}`))
    expect(missed).toEqual([])
  })

  it('the exceptions still exist', () => {
    for (const file of Object.keys(OWN_WAY)) expect(files, file).toContain(file)
  })
})
