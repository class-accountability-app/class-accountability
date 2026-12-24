import type { Locale } from '@/i18n/config'
import { addDaysYmd, tokyoToday } from './date'
import type { TeamBoard, TeamBoardSnapshotTask, TeamBoardTask } from './teacher-board'

// The board on /teachers/demo: an invented team, in the same shape
// organizer_team_board() returns, so the real component draws it. Every name,
// number and link is made up. The project started three weeks ago and is due in
// two, counted from today, so the demo never looks abandoned.

const TEXT = {
  ja: {
    project: '地域の観光を考える：最終発表',
    team: 'チームみかん',
    people: { aoi: 'あおい', haruto: 'はると', minami: 'みなみ', sora: 'そら' },
    topic: 'テーマと構成を決める',
    notes: '調査メモ',
    survey: 'アンケートの回答',
    surveyUnit: '件',
    script: '発表原稿',
    slides: 'スライド',
    slidesUnit: '枚',
    references: '参考文献リスト',
    rehearsal: 'リハーサル',
    noteSurvey: '回答が集まってきました。あと15件です。来週から集計を始めます。',
    noteSlides: '前半のデザインが決まりました。残りは原稿ができてから作ります。',
    noteScript: '構成どおりに書き進めています。',
    noteNotes: '調査メモは終わりました。次は参考文献を手伝います。',
    midCheck: '中間の確認',
    rehearsalMeeting: 'リハーサルの日程',
    linkPlan: '発表の構成案',
    linkData: 'アンケートのフォーム',
  },
  en: {
    project: 'Rethinking local tourism: final presentation',
    team: 'Team Mikan',
    people: { aoi: 'Aoi', haruto: 'Haruto', minami: 'Minami', sora: 'Sora' },
    topic: 'Choose the topic and outline',
    notes: 'Research notes',
    survey: 'Survey answers',
    surveyUnit: 'answers',
    script: 'Talk script',
    slides: 'Slides',
    slidesUnit: 'slides',
    references: 'Reference list',
    rehearsal: 'Rehearsal',
    noteSurvey: 'Answers are coming in, 15 to go. I’ll start on the results next week.',
    noteSlides: 'The first half has its design. I’ll make the rest once the script is ready.',
    noteScript: 'Writing it up, following our outline.',
    noteNotes: 'The research notes are done. I’ll help with the references next.',
    midCheck: 'Halfway check',
    rehearsalMeeting: 'Rehearsal date',
    linkPlan: 'Presentation outline',
    linkData: 'Survey form',
  },
} as const

export function demoBoard(locale: Locale, now: Date = new Date()): TeamBoard {
  const x = TEXT[locale]
  const today = tokyoToday(now)
  const day = (offset: number) => addDaysYmd(today, offset)
  // A moment on that Tokyo day.
  const at = (offset: number, time = '12:00') => `${day(offset)}T${time}:00+09:00`
  const { aoi, haruto, minami, sora } = x.people

  const task = (t: Partial<TeamBoardTask> & Pick<TeamBoardTask, 'title' | 'metric' | 'status' | 'due'>): TeamBoardTask => ({
    owner: null,
    unit: null,
    target_amount: null,
    total: null,
    last_logged_at: null,
    source_kind: null,
    in_app: false,
    ...t,
  })
  // A check-in's copy of one task, with the total it had that day.
  const shared = (t: TeamBoardTask, total: number): TeamBoardSnapshotTask => ({
    title: t.title,
    metric: t.metric,
    unit: t.unit,
    target_amount: t.target_amount,
    status: t.status,
    total,
  })

  const topic = task({ title: x.topic, owner: aoi, metric: 'status', status: 'done', due: day(-14) })
  const notes = task({
    title: x.notes,
    owner: haruto,
    metric: 'characters',
    target_amount: 2000,
    total: 2140,
    status: 'done',
    due: day(-4),
    last_logged_at: at(-6),
    in_app: true,
  })
  const survey = task({
    title: x.survey,
    owner: minami,
    metric: 'count',
    unit: x.surveyUnit,
    target_amount: 60,
    total: 45,
    status: 'doing',
    due: day(2),
    last_logged_at: at(-1),
    source_kind: 'sheet',
  })
  const script = task({
    title: x.script,
    owner: aoi,
    metric: 'characters',
    target_amount: 3000,
    total: 1850,
    status: 'doing',
    due: day(7),
    last_logged_at: at(0),
    in_app: true,
  })
  const slides = task({
    title: x.slides,
    owner: sora,
    metric: 'count',
    unit: x.slidesUnit,
    target_amount: 15,
    total: 6,
    status: 'doing',
    due: day(9),
    last_logged_at: at(-3),
    source_kind: 'slides',
  })
  const references = task({ title: x.references, owner: sora, metric: 'status', status: 'todo', due: day(9) })
  const rehearsal = task({ title: x.rehearsal, metric: 'status', status: 'todo', due: day(12) })

  return {
    project: { id: 'demo', title: x.project, start_date: day(-21), deadline: day(14), status: 'active' },
    team: { name: x.team, team_no: 1, members: Object.values(x.people) },
    tasks: [topic, notes, survey, script, slides, references, rehearsal],
    // Newest first; a round is four days, and the current one began yesterday.
    checkins: [
      { name: minami, round_start: day(-1), created_at: at(-1, '18:00'), note: x.noteSurvey, tasks: [shared(survey, 45)] },
      { name: sora, round_start: day(-5), created_at: at(-3, '20:00'), note: x.noteSlides, tasks: [shared(slides, 6)] },
      { name: aoi, round_start: day(-5), created_at: at(-4, '19:00'), note: x.noteScript, tasks: [shared(script, 1200)] },
      { name: haruto, round_start: day(-5), created_at: at(-5, '17:00'), note: x.noteNotes, tasks: [shared(notes, 2140)] },
    ],
    checkins_since: null,
    // example.com is reserved for examples, so the links lead nowhere real.
    links: [
      { title: x.linkPlan, url: 'https://example.com/' },
      { title: x.linkData, url: 'https://example.com/' },
    ],
    meetings: [
      { title: x.rehearsalMeeting, status: 'open', duration_minutes: 60, starts_at: null },
      { title: x.midCheck, status: 'confirmed', duration_minutes: 30, starts_at: at(2, '16:30') },
    ],
  }
}
