import type { DocNode } from './char-count'
import { formatFullDate, formatFullDateTime } from './date'
import type { Locale } from '@/i18n/config'

// 「自分のデータをダウンロード」 (0067): turns what my_data() returns into one
// text file a person can read. What is in it is decided by the database.

type Metric = 'status' | 'count' | 'characters'
type Measured = { metric: Metric; unit: string | null }

export type MyData = {
  account: { email: string; name: string; university: string | null; created_at: string; teacher: boolean; teacher_since: string | null }
  classes: { name: string; university: string; term: string; role: string; joined_at: string }[]
  teams: { class: string; name: string | null; joined_at: string }[]
  invitations: { class: string; kind: 'invite' | 'request'; sent: boolean; status: string; at: string }[]
  projects_started: { title: string; at: string }[]
  tasks: (Measured & {
    project: string; title: string; target: number | null; status: string
    due: string | null; done_at: string | null; stuck_note: string | null
  })[]
  files: { project: string; task: string; name: string | null; at: string }[]
  progress: (Measured & { project: string; task: string; value: number; note: string | null; source: string; at: string })[]
  checkins: {
    project: string; note: string | null; at: string
    tasks: (Measured & { title: string; target_amount: number | null; total: number | null; status: string })[]
  }[]
  writing: { project: string; task: string; content: DocNode; characters: number; at: string; versions: number }[]
  polls_started: { project: string; title: string; at: string }[]
  poll_answers: { project: string; title: string; time: string; answer: string }[]
  links: { project: string; title: string; url: string; at: string }[]
  nudges_sent: { text: string | null; at: string }[]
  nudges_received: number
  settings: {
    last_seen_at: string | null; share_online: boolean | null; away_until: string | null
    research_excluded: boolean; google_since: string | null; calendar_since: string | null
    devices: { name: string | null; at: string }[]
  }
  announcements: { class: string; text: string; at: string }[]
  plans: { class: string; term_start: string; kind: string }[]
  licence_until: string | null
  payments: { class: string | null; term_start: string; amount: number; currency: string; at: string }[]
}

// The app's words by full key, e.g. t('myData.title').
type Words = (key: string, values?: Record<string, string | number>) => string

// The editor's JSON as plain text: a line per paragraph, lists with their
// marks, two spaces per level.
export function docText(doc: DocNode): string {
  const lines: string[] = []
  const inline = (node: DocNode): string =>
    node.type === 'hardBreak' ? '\n' : (node.text ?? '') + (node.content ?? []).map(inline).join('')
  const walk = (node: DocNode, indent: string) => {
    if (node.type === 'bulletList' || node.type === 'orderedList') {
      let n = Number(node.attrs?.start ?? 1)
      for (const item of node.content ?? []) {
        const mark = node.type === 'orderedList' ? `${n++}. ` : '- '
        const at = lines.length
        for (const child of item.content ?? []) walk(child, `${indent}  `)
        if (at < lines.length) lines[at] = indent + mark + lines[at].slice(indent.length + 2)
      }
    } else if (node.type === 'paragraph' || node.type === 'heading') {
      for (const line of inline(node).split('\n')) lines.push(indent + line)
    } else {
      node.content?.forEach((child) => walk(child, indent))
    }
  }
  walk(doc, '')
  return lines.join('\n')
}

export function myDataText(data: MyData, t: Words, locale: Locale, contact: string, now: Date = new Date()): string {
  const m = (key: string, values?: Record<string, string | number>) => t(`myData.${key}`, values)
  const day = (value: string) => formatFullDate(value, locale)
  const time = (value: string) => formatFullDateTime(value, locale)
  const amount = (n: number, { metric, unit }: Measured) =>
    metric === 'characters' ? t('units.character_count', { count: n }) : `${n}${locale === 'en' && unit ? ' ' : ''}${unit ?? ''}`
  // A note or message can have several lines: the later ones stay under it.
  const under = (text: string) => `    ${text.replace(/\n/g, '\n    ')}`

  const parts: string[] = [
    [m('title'), m('made', { at: time(now.toISOString()) }), '', m('intro', { name: data.account.name })].join('\n'),
  ]
  const section = (key: string, lines: (string | null)[]) => {
    const kept = lines.filter((line): line is string => line !== null)
    if (kept.length > 0) parts.push([`■ ${m(key)}`, ...kept].join('\n'))
  }

  const { account, settings } = data
  section('account', [
    m('name', { value: account.name }),
    m('email', { value: account.email }),
    account.university && m('university', { value: account.university }),
    m('created', { value: day(account.created_at) }),
    m('teacher', {
      value: !account.teacher ? m('teacherNo') : account.teacher_since ? day(account.teacher_since) : m('teacherYes'),
    }),
  ])
  section('classes', data.classes.map((c) =>
    m('classLine', { name: c.name, university: c.university, term: c.term, role: m(c.role === 'organizer' ? 'roleOrganizer' : 'roleStudent'), at: day(c.joined_at) })
  ))
  section('teams', data.teams.map((x) => m('teamLine', { class: x.class, name: x.name ?? m('teamNoName'), at: day(x.joined_at) })))
  section('invitations', data.invitations.map((i) =>
    m('inviteLine', { at: day(i.at), class: i.class, kind: m(`kind.${i.kind}${i.sent ? 'Sent' : 'Got'}`), status: m(`inviteStatus.${i.status}`) })
  ))
  section('projectsStarted', data.projects_started.map((p) => m('dated', { at: day(p.at), text: p.title })))
  section('tasks', data.tasks.flatMap((x) => [
    m('taskLine', { project: x.project, title: x.title, status: t(`project.status.${x.status}`) }),
    x.target === null ? null : under(m('goal', { value: amount(x.target, x) })),
    x.due && under(m('due', { value: day(x.due) })),
    x.done_at && under(m('doneOn', { value: day(x.done_at) })),
    x.stuck_note && under(m('stuck', { value: x.stuck_note })),
  ]))
  section('files', data.files.map((f) => m('fileLine', { at: day(f.at), project: f.project, task: f.task, name: f.name ?? '' })))
  section('progress', data.progress.flatMap((x) => [
    m('progressLine', { at: time(x.at), project: x.project, task: x.task, value: amount(x.value, x), source: m(`source.${x.source}`) }),
    x.note && under(m('note', { value: x.note })),
  ]))
  section('checkins', data.checkins.flatMap((c) => [
    m('dated', { at: time(c.at), text: c.project }),
    c.note && under(m('checkinNote', { value: c.note })),
    ...c.tasks.map((x) => {
      const total = x.total === null ? '' : `  ${amount(x.total, x)}${x.target_amount === null ? '' : ` / ${amount(x.target_amount, x)}`}`
      return under(`${x.title}${total}  ${t(`project.status.${x.status}`)}`)
    }),
  ]))
  section('writing', data.writing.map((w) =>
    [m('writingHead', { project: w.project, task: w.task, count: w.characters, at: time(w.at), versions: w.versions }), '', docText(w.content), ''].join('\n')
  ))
  section('pollsStarted', data.polls_started.map((p) => m('dated', { at: day(p.at), text: `${p.project}  ${p.title}` })))
  section('pollAnswers', data.poll_answers.map((a) =>
    m('answerLine', { project: a.project, title: a.title, time: time(a.time), answer: t(`project.vote.answers.${a.answer}`) })
  ))
  section('links', data.links.map((l) => m('linkLine', { at: day(l.at), project: l.project, title: l.title, url: l.url })))
  section('nudges', data.nudges_sent.length + data.nudges_received === 0 ? [] : [
    m('nudgesSent', { count: data.nudges_sent.length }),
    ...data.nudges_sent.map((n) => under(m('dated', { at: time(n.at), text: n.text ?? '' }).trimEnd())),
    m('nudgesGot', { count: data.nudges_received }),
  ])
  section('settings', [
    settings.last_seen_at && m('lastSeen', { value: time(settings.last_seen_at) }),
    settings.share_online === null ? null : m('online', { value: m(settings.share_online ? 'on' : 'off') }),
    settings.away_until && m('away', { value: day(settings.away_until) }),
    settings.google_since && m('google', { value: day(settings.google_since) }),
    settings.calendar_since && m('calendar', { value: day(settings.calendar_since) }),
    ...settings.devices.map((d) => m('device', { name: d.name ?? '-', at: day(d.at) })),
    settings.research_excluded ? m('research') : null,
  ])
  section('announcements', data.announcements.flatMap((a) => [m('announceLine', { at: time(a.at), class: a.class }), under(a.text)]))
  section('plans', [
    ...data.plans.map((p) => m('planLine', { class: p.class, term: day(p.term_start), kind: m(`planKind.${p.kind}`) })),
    data.licence_until && m('licence', { value: day(data.licence_until) }),
  ])
  section('payments', data.payments.map((p) =>
    m('paymentLine', { at: day(p.at), class: p.class ?? m('classGone'), term: day(p.term_start), amount: p.amount, currency: p.currency.toUpperCase() })
  ))
  section('notHere', ['not1', 'not2', 'not3', 'not4', 'not5'].map((key) => `- ${m(key)}`))
  parts.push(m('contact', { email: contact }))

  // The mark at the start tells phones and Notepad that this is UTF-8;
  // Windows line ends read correctly everywhere.
  return `\uFEFF${parts.join('\n\n')}\n`.replace(/\n/g, '\r\n')
}
