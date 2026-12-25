import { createTranslator } from 'next-intl'
import { describe, expect, it } from 'vitest'
import en from '../messages/en.json'
import ja from '../messages/ja.json'
import type { DocNode } from './char-count'
import { docText, myDataText, type MyData } from './my-data'

const NOW = new Date('2026-12-25T04:05:00Z')
const p = (text: string): DocNode => ({ type: 'paragraph', content: [{ type: 'text', text }] })
const item = (...content: DocNode[]): DocNode => ({ type: 'listItem', content })

// A word that isn't there stops the test, so every kind and status is covered.
function words(locale: 'ja' | 'en') {
  const onError = (error: Error) => {
    throw error
  }
  const t = locale === 'ja'
    ? createTranslator({ locale, messages: ja, onError })
    : createTranslator({ locale, messages: en, onError })
  return t as unknown as (key: string, values?: Record<string, string | number>) => string
}

const at = '2026-12-01T03:00:00+00:00'
const base = { project: '最終発表', task: 'スライド' }
const full: MyData = {
  account: { email: 'yui@example.com', name: 'Yui', university: 'A大学', created_at: at, teacher: true, teacher_since: at },
  classes: ['student', 'organizer'].map((role) => ({ name: 'ゼミ', university: 'A大学', term: '秋', role, joined_at: at })),
  teams: [{ class: 'ゼミ', name: null, joined_at: at }],
  invitations: (['invite', 'request'] as const).flatMap((kind) =>
    [true, false].flatMap((sent) => ['pending', 'accepted', 'declined'].map((status) => ({ class: 'ゼミ', kind, sent, status, at })))
  ),
  projects_started: [{ title: '最終発表', at }],
  tasks: ['todo', 'doing', 'done'].map((status) => ({
    project: '最終発表', title: 'スライド', metric: 'count', unit: '枚', target: 10, status, due: '2026-12-20', done_at: at, stuck_note: '図が作れない',
  })),
  files: [{ ...base, name: 'スライド（Yui）', at }],
  progress: ['manual', 'document', 'google_docs', 'google_slides', 'google_sheets'].map((source) => ({
    ...base, metric: 'count', unit: '枚', value: 3, note: '1行目\n2行目', source, at,
  })),
  checkins: [{
    project: '最終発表', note: 'あと少し', at,
    tasks: [
      { title: 'スライド', metric: 'count', unit: '枚', target_amount: 10, total: 3, status: 'doing' },
      { title: '予約', metric: 'status', unit: null, target_amount: null, total: null, status: 'done' },
    ],
  }],
  writing: [{ ...base, content: { type: 'doc', content: [p('はじめに'), p('{braces} <b>')] }, characters: 14, at, versions: 2 }],
  polls_started: [{ project: '最終発表', title: '中間', at }],
  poll_answers: ['yes', 'maybe', 'no'].map((answer) => ({ project: '最終発表', title: '中間', time: at, answer })),
  links: [{ project: '最終発表', title: '資料', url: 'https://example.com/', at }],
  nudges_sent: [{ text: 'どう？', at }, { text: null, at }],
  nudges_received: 4,
  settings: {
    last_seen_at: at, share_online: false, away_until: '2026-12-30', research_excluded: true,
    google_since: at, calendar_since: at, devices: [{ name: 'iPhone', at }],
  },
  announcements: [{ class: 'ゼミ', text: '来週は休講です', at }],
  plans: ['free', 'paid', 'invoice', 'legacy'].map((kind) => ({ class: 'ゼミ', term_start: '2026-10-01', kind })),
  licence_until: '2027-03-31',
  payments: [{ class: null, term_start: '2026-10-01', amount: 3000, currency: 'jpy', at }],
}
const empty: MyData = {
  account: { email: 'ken@example.com', name: 'Ken', university: null, created_at: at, teacher: false, teacher_since: null },
  classes: [], teams: [], invitations: [], projects_started: [], tasks: [], files: [], progress: [], checkins: [], writing: [],
  polls_started: [], poll_answers: [], links: [], nudges_sent: [], nudges_received: 0,
  settings: { last_seen_at: null, share_online: null, away_until: null, research_excluded: false, google_since: null, calendar_since: null, devices: [] },
  announcements: [], plans: [], licence_until: null, payments: [],
}

describe('docText', () => {
  it('keeps headings, line breaks, blank lines and nested lists', () => {
    const doc: DocNode = { type: 'doc', content: [
      { type: 'heading', content: [{ type: 'text', text: '題' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'a' }, { type: 'hardBreak' }, { type: 'text', text: 'b' }] },
      { type: 'paragraph' },
      { type: 'orderedList', attrs: { start: 3 }, content: [
        item(p('three'), { type: 'bulletList', content: [item(p('deep')), item(p('deeper'))] }),
        item(p('four'), p('more')),
      ] },
    ] }
    expect(docText(doc)).toBe('題\na\nb\n\n3. three\n  - deep\n  - deeper\n4. four\n  more')
  })
})

describe('myDataText', () => {
  it('writes every section, with whole dates in Japan time', () => {
    const text = myDataText(full, words('ja'), 'ja', 'contact@example.com', NOW)
    expect(text.startsWith('\uFEFFStudy Pods：自分のデータ\r\n作成日時：2026年12月25日 13:05（日本時間）')).toBe(true)
    for (const part of ['yui@example.com', '目標：10枚', '困っています：図が作れない', '    メモ：1行目\r\n    2行目', 'スライド  3枚 / 10枚  進行中',
      '予約  完了', 'はじめに\r\n{braces} <b>', '送った声かけ：2件', '届いた声かけ：4件', '来週は休講です', '削除したクラス：2026年10月1日からの学期　3000 JPY']) {
      expect(text).toContain(part)
    }
    expect(text.replace(/\r\n/g, '')).not.toContain('\n')
  })

  it('works in English', () => {
    const text = myDataText(full, words('en'), 'en', 'contact@example.com', NOW)
    expect(text).toMatch(/Made on Dec 25, 2026, 1:05\sPM \(Japan time\)/)
    expect(text).toContain('Characters: 14.')
  })

  it('leaves out what there is no data for', () => {
    const text = myDataText(empty, words('ja'), 'ja', 'contact@example.com', NOW)
    expect(text.match(/^■ .*$/gm)?.map((line) => line.trim())).toEqual(['■ アカウント', '■ ここに載っていないもの'])
  })
})
