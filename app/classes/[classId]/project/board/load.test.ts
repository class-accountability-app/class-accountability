import { describe, expect, it, vi } from 'vitest'
import { loadMyPodProject } from '../load'
import { loadBoard } from './load'

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }))

type Answer = { data: unknown; error: { message: string } | null }
type Db = Parameters<typeof loadBoard>[0]

// A stand-in database that answers in rounds: a query is sent when it is
// awaited, and a round answers everything sent so far. So the number of
// rounds is the number of trips a reader waits for, whatever the machine's
// speed.
function fakeDb(answers: Record<string, unknown>, failing: string[] = []) {
  let waiting: { name: string; answer: () => void }[] = []
  const query = (name: string) => {
    let single = false
    const builder: object = new Proxy(
      {},
      {
        get(_, key) {
          if (key === 'then') {
            return (ok: (a: Answer) => unknown, bad: (e: unknown) => unknown) =>
              new Promise<Answer>((resolve) => {
                const rows = answers[name] ?? []
                const data = single && Array.isArray(rows) ? (rows[0] ?? null) : rows
                const failed = failing.includes(name)
                waiting.push({ name, answer: () => resolve(failed ? { data: null, error: { message: 'missing' } } : { data, error: null }) })
              }).then(ok, bad)
          }
          if (key === 'maybeSingle') single = true
          return () => builder
        },
      }
    )
    return builder
  }
  const db = { from: query, rpc: query } as unknown as Db
  async function run<T>(work: Promise<T>): Promise<{ result: T; rounds: string[][] }> {
    const rounds: string[][] = []
    let done = false
    const finished = work.finally(() => (done = true))
    for (;;) {
      await new Promise((r) => setImmediate(r)) // everything that can be sent is sent
      if (done || waiting.length === 0) break
      const round = waiting
      waiting = []
      rounds.push(round.map((q) => q.name))
      round.forEach((q) => q.answer())
    }
    return { result: await finished, rounds }
  }
  return { db, run }
}

const ids = { classId: 'c', podId: 'p', projectId: 'j', userId: 'me' }
const task = (id: string, owner_id: string | null) => ({ id, owner_id, title: id, metric: 'count', target_amount: 10, status: 'doing', projects: { title: 'P' } })
const full = {
  project_tasks: [task('a', 'me'), task('b', 'me'), task('c', 'other')],
  task_sources: [{ task_id: 'a', kind: 'doc' }, { task_id: 'c', kind: 'doc' }],
  task_dependencies: [{ task_id: 'b', depends_on: 'a' }],
  project_task_totals: [{ task_id: 'a', total: '4' }],
  my_task_sync_status: [{ last_checked_at: '2026-12-25T00:00:00Z' }],
  meeting_polls: [{ id: 'm', status: 'open' }],
  meeting_poll_options: [{ id: 'o', poll_id: 'm', starts_at: '2026-12-26T00:00:00Z' }],
  meeting_poll_votes: [{ option_id: 'o', user_id: 'me', answer: 'yes' }],
}

describe('loadBoard', () => {
  it('reads a full board in three steps', async () => {
    const { db, run } = fakeDb(full)
    const { result, rounds } = await run(loadBoard(db, ids))
    expect(rounds).toHaveLength(3)
    // Only what needs ids from an earlier answer comes later.
    expect([...rounds[1]].sort()).toEqual(['meeting_poll_options', 'task_dependencies', 'task_sources'])
    expect([...rounds[2]].sort()).toEqual(['meeting_poll_votes', 'my_task_sync_status'])
    expect(result.tasks.map((x) => x.id)).toEqual(['a', 'b', 'c'])
    expect(result.liveTotals.get('a')).toBe(4)
    expect(result.polls[0].votes).toHaveLength(1)
    expect(result.deps).toEqual(full.task_dependencies)
    // 「困っています」 of the whole team, with the project it is in (0077).
    expect(result.stuck.map((x) => x.projectTitle)).toEqual(['P', 'P', 'P'])
  })

  it('asks for the last Google check of my own linked tasks only', async () => {
    const { db, run } = fakeDb(full)
    const { result, rounds } = await run(loadBoard(db, ids))
    expect(rounds.flat().filter((name) => name === 'my_task_sync_status')).toHaveLength(1)
    expect([...result.lastChecked.keys()]).toEqual(['a'])
  })

  it('reads a project without tasks or polls in one step', async () => {
    const { db, run } = fakeDb({})
    const { result, rounds } = await run(loadBoard(db, ids))
    expect(rounds).toHaveLength(1)
    expect(result.deps).toEqual([]) // an empty list, not "failed"
  })

  it('keeps "failed" apart from "empty", so the board can leave a card out', async () => {
    const { db, run } = fakeDb(full, ['project_links', 'team_presence', 'task_dependencies', 'project_task_totals'])
    const { result } = await run(loadBoard(db, ids))
    expect(result.linkRows).toBeNull()
    expect(result.presenceRows).toBeNull()
    expect(result.deps).toBeNull()
    expect(result.teamLive).toBe(false)
  })
})

describe('loadMyPodProject', () => {
  it('reads my team, its projects and its members in one step', async () => {
    const project = (id: string, deadline: string | null) => ({ id, title: id, deadline, created_at: '2026-12-01' })
    const member = (user_id: string, name: string | null) => ({ user_id, profiles: name && { display_name: name } })
    const { db, run } = fakeDb({
      pairing_members: [
        { pairing_id: 'p', pairings: { projects: [project('later', null), project('soon', '2999-12-31')], pairing_members: [member('me', 'Yui'), member('x', null)] } },
      ],
    })
    const { result, rounds } = await run(loadMyPodProject(db, 'c', 'me', '?'))
    expect(rounds).toEqual([['pairing_members']])
    expect(result?.project?.id).toBe('soon')
    expect(result?.projects).toHaveLength(2)
    expect(result?.members).toEqual([{ id: 'me', name: 'Yui' }, { id: 'x', name: '?' }])
  })

  it('is null without a team', async () => {
    const { db, run } = fakeDb({})
    expect((await run(loadMyPodProject(db, 'c', 'me', '?'))).result).toBeNull()
  })
})
