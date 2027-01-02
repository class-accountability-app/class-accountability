import { describe, expect, it } from 'vitest'
import { inGroups } from './in-groups'

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

describe('inGroups', () => {
  it('does every item once, never more than the size at a time', async () => {
    const done: number[] = []
    let running = 0
    let most = 0
    await inGroups([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      most = Math.max(most, ++running)
      await wait(n % 2 ? 4 : 1)
      running--
      done.push(n)
    }, () => {
      throw new Error('nothing fails here')
    })
    expect([...done].sort()).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(most).toBe(3)
  })

  it('goes on after one that fails', async () => {
    const done: string[] = []
    const errors: unknown[] = []
    await inGroups(['a', 'b', 'c'], 1, async (s) => {
      if (s === 'b') throw new Error('no')
      done.push(s)
    }, (e) => errors.push((e as Error).message))
    expect(done).toEqual(['a', 'c'])
    expect(errors).toEqual(['no'])
  })

  it('has nothing to do for nobody', async () => {
    await expect(inGroups([], 5, async () => undefined, () => undefined)).resolves.toBeUndefined()
  })
})
