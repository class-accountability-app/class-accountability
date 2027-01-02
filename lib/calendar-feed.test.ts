import { describe, expect, it } from 'vitest'
import { feedIcs, feedPath, tokenFromFile, webcalUrl, type Feed } from './calendar-feed'
import { isPublicPath } from './public-paths'

const TOKEN = '0123456789abcdef'.repeat(4)
const NOW = new Date('2026-12-24T00:00:00Z')
const labels = {
  name: 'Study Pods',
  due: (title: string) => `期限：${title}`,
  checkin: (project: string) => `チェックイン：${project}`,
}
const feed: Feed = {
  locale: 'ja',
  events: [
    { kind: 'due', id: 't1', title: 'スライド; 前半', project: '最終発表', project_id: 'p1', class_id: 'c1', day: '2026-12-31', starts_at: null, minutes: null },
    { kind: 'meeting', id: 'm1', title: '中間の確認', project: '最終発表', project_id: 'p1', class_id: 'c1', day: '2026-12-26', starts_at: '2026-12-26T07:30:00+00:00', minutes: 45 },
    { kind: 'checkin', id: 'p1', title: null, project: '最終発表', project_id: 'p1', class_id: 'c1', day: '2026-12-27', starts_at: null, minutes: null },
  ],
}

// What a calendar app does first: join folded lines, then read NAME:value.
function read(ics: string) {
  const lines = ics.replace(/\r\n /g, '').split('\r\n')
  const events: Record<string, string>[] = []
  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') events.push({})
    else if (events.length > 0 && line.includes(':')) {
      const at = line.indexOf(':')
      events[events.length - 1][line.slice(0, at)] ??= line.slice(at + 1)
    }
  }
  return { lines, events }
}

describe('the feed’s address', () => {
  it('round-trips the token and accepts nothing else', () => {
    const path = feedPath(TOKEN)
    expect(tokenFromFile(path.split('/').pop()!)).toBe(TOKEN)
    for (const bad of [TOKEN, `${TOKEN}.txt`, `${TOKEN.toUpperCase()}.ics`, `${TOKEN}0.ics`, 'x.ics', `${TOKEN}.ics\n`]) {
      expect(tokenFromFile(bad)).toBeNull()
    }
  })

  it('is open without a login, unlike the rest of /api', () => {
    expect(isPublicPath(feedPath(TOKEN))).toBe(true)
    for (const path of ['/api/calendar', '/api/calendar/x.ics', `${feedPath(TOKEN)}/x`, '/api/google/connect']) {
      expect(isPublicPath(path)).toBe(false)
    }
  })

  it('has a webcal form for Apple Calendar', () => {
    expect(webcalUrl('https://www.study-pods.org/api/calendar/x.ics')).toBe('webcal://www.study-pods.org/api/calendar/x.ics')
  })
})

describe('feedIcs', () => {
  const ics = feedIcs(feed, labels, 'https://www.study-pods.org', NOW)
  const { lines, events } = read(ics)

  it('is one calendar with each event once', () => {
    expect(lines[0]).toBe('BEGIN:VCALENDAR')
    expect(lines).toContain('X-WR-CALNAME:Study Pods')
    expect(lines.filter((l) => l === 'END:VEVENT')).toHaveLength(3)
    expect(new Set(events.map((e) => e.UID)).size).toBe(3)
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
  })

  it('makes due and check-in days all-day and free', () => {
    expect(events[0]).toMatchObject({
      'DTSTART;VALUE=DATE': '20261231',
      'DTEND;VALUE=DATE': '20270101',
      TRANSP: 'TRANSPARENT',
      SUMMARY: '期限：スライド\\; 前半',
      DESCRIPTION: '最終発表',
      URL: 'https://www.study-pods.org/classes/c1/project/open/p1',
    })
    expect(events[2]).toMatchObject({
      'DTSTART;VALUE=DATE': '20261227',
      SUMMARY: 'チェックイン：最終発表',
      URL: 'https://www.study-pods.org/classes/c1/project/open/p1?to=checkin',
    })
  })

  it('gives a meeting its time and length, and its page', () => {
    expect(events[1]).toMatchObject({
      DTSTART: '20261226T073000Z',
      DTEND: '20261226T081500Z',
      URL: 'https://www.study-pods.org/classes/c1/project/meetings/m1',
    })
    expect(events[1].TRANSP).toBeUndefined()
  })

  it('keeps an event’s id when its day changes, so it moves instead of doubling', () => {
    const moved = feedIcs({ ...feed, events: [{ ...feed.events[0], day: '2027-01-05' }] }, labels, 'https://x.test', NOW)
    expect(read(moved).events[0].UID).toBe(events[0].UID)
  })

  it('leads to the board when the entry doesn’t say which project it is of (before 0078)', () => {
    const before = { ...feed, events: [feed.events[0], feed.events[2]].map((e) => ({ ...e, project_id: undefined })) }
    const urls = read(feedIcs(before, labels, 'https://x.test', NOW)).events.map((e) => e.URL)
    expect(urls).toEqual(['https://x.test/classes/c1/project', 'https://x.test/classes/c1/project/checkin'])
  })

  it('works with nothing in it', () => {
    expect(read(feedIcs({ locale: 'ja', events: [] }, labels, 'https://x.test', NOW)).events).toHaveLength(0)
  })
})
