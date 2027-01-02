import { describe, expect, it } from 'vitest'
import { groupRoster, isLastInTeam, splitPreview, tellApart, type RosterRow } from './organizer'

const row = (id: string, pod: string | null, no: number | null, name: string | null = null): RosterRow => ({
  user_id: id,
  display_name: id,
  pod_id: pod,
  team_no: no,
  team_name: name,
  joined_at: '2026-10-01T00:00:00Z',
})

describe('organizer tools', () => {
  it('gives a longer name to students who share one, and only to them', () => {
    const rows = [row('1', 'p1', 1), row('2', null, null), row('3', 'p1', 1)]
    rows[0].display_name = 'さくら'
    rows[1].display_name = ' さくら '
    rows[2].display_name = 'けん'
    const named = tellApart(rows, (r) => `${r.display_name.trim()}（${r.team_no ?? 'なし'}）`)
    expect(named.map((r) => r.display_name)).toEqual(['さくら（1）', 'さくら（なし）', 'けん'])
    expect(named.map((r) => r.user_id)).toEqual(['1', '2', '3'])
  })

  it('groups the roster: no team first, then teams in order', () => {
    const { unassigned, teams } = groupRoster([row('a', null, null), row('b', 'p2', 2), row('c', 'p1', 1, 'Sakura'), row('d', 'p2', 2)])
    expect(unassigned.map((r) => r.user_id)).toEqual(['a'])
    expect(teams.map((t) => [t.teamNo, t.name, t.members.length])).toEqual([
      [1, 'Sakura', 1],
      [2, null, 2],
    ])
  })

  it('knows when a move would leave a team empty', () => {
    const rows = [row('a', null, null), row('b', 'p1', 1), row('c', 'p2', 2), row('d', 'p2', 2)]
    expect(['a', 'b', 'c', 'nobody'].map((id) => isLastInTeam(rows, id))).toEqual([false, true, false, false])
  })

  it('previews auto-split like the database (sizes differ by at most one)', () => {
    expect(splitPreview(5, 2)).toEqual([2, 2, 1])
    expect(splitPreview(10, 4)).toEqual([4, 3, 3])
    expect(splitPreview(12, 4)).toEqual([4, 4, 4])
    expect(splitPreview(0, 3)).toEqual([])
  })
})
