import { describe, expect, it } from 'vitest'
import { morningPush, type MorningNews } from './morning'
import { PUSH_PATH, projectPath } from './push-path'

const one = '00000000-0000-4000-8000-0000000000c1'
const two = '00000000-0000-4000-8000-0000000000c2'
const p1 = '00000000-0000-4000-8000-0000000000b1'
const p2 = '00000000-0000-4000-8000-0000000000b2'
const due = (task: string, classId = one, projectId = p1): MorningNews => ({ kind: 'task_due_soon', classId, projectId, id: task, task })
const stalled = (task: string, classId = one, projectId = p1): MorningNews => ({ kind: 'task_stalled', classId, projectId, id: task, task })
const checkin = (classId = one, projectId = p1): MorningNews => ({ kind: 'checkin_due', classId, projectId })
const week = (classId = one, projectId = p1): MorningNews => ({ kind: 'weekly_digest', classId, projectId })

describe('morningPush', () => {
  it('keeps the words of one thing alone', () => {
    expect(morningPush([due('原稿')])).toMatchObject({ kind: 'task_due_soon', path: projectPath(one) })
    expect(morningPush([due('原稿')])?.text('ja').body).toBe('「原稿」の期限は明日です')
    expect(morningPush([stalled('Deck')])?.text('en').body).toBe('“Deck” hasn’t moved for 3 days. Even a little progress helps')
    expect(morningPush([checkin()])?.kind).toBe('checkin_due')
    expect(morningPush([week()])?.kind).toBe('weekly_digest')
  })

  it('tells of two tasks due tomorrow in one push: the second never replaced the first', () => {
    const push = morningPush([due('A'), due('B')])
    expect(push?.kind).toBe('morning')
    expect(push?.text('ja').body).toBe('明日が期限のタスク：2件')
    expect(push?.text('en').body).toBe('Tasks due tomorrow: 2')
  })

  it('puts a busy Monday into one push, without the new week and without names', () => {
    const push = morningPush([checkin(), checkin(), due('A'), due('B'), stalled('C'), stalled('D'), stalled('E'), week(), week()])
    expect(push?.text('ja').body).toBe('今日はチェックインの日です。明日が期限のタスク：2件。3日以上止まっているタスク：3件')
    expect(push?.text('en').body).toBe('Today is check-in day. Tasks due tomorrow: 2. Tasks with no progress for 3 days: 3')
  })

  it('counts a task that is due and stands still once', () => {
    expect(morningPush([due('A'), stalled('A')])?.text('ja').body).toBe('「A」の期限は明日です')
  })

  it('says a check-in day once for two projects', () => {
    expect(morningPush([checkin(), checkin(), week()])?.text('ja').body).toBe('今日はチェックインの日です。チームに進み具合を共有しましょう')
  })

  it('opens the board, or Home when the news is of two classes', () => {
    expect(morningPush([due('A'), checkin()])?.path).toBe(projectPath(one))
    expect(morningPush([due('A'), checkin(two)])?.path).toBe('/')
    // A new week that isn't told doesn't decide where the push leads.
    expect(morningPush([due('A'), week(two)])?.path).toBe(projectPath(one))
    expect(PUSH_PATH.test('/')).toBe(true)
  })

  it('names the project when all of it is about one (0078)', () => {
    expect(morningPush([due('A'), checkin()])?.project).toBe(p1)
    expect(morningPush([due('A'), checkin(one, p2)])?.project).toBeUndefined()
    expect(morningPush([due('A'), week(one, p2)])?.project).toBe(p1)
  })

  it('sends nothing when nothing is left to say', () => {
    expect(morningPush([])).toBeNull()
  })
})
