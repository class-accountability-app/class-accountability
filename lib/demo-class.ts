import type { Locale } from '@/i18n/config'
import { roundStartFor } from './checkin'
import type { ClassDetails } from './class-details'
import { exampleTerm, termEndOf, termStartOf, type ClassPlanStatus } from './class-plan'
import { CLASS_PROJECTS_MAX, type ClassProjectTask } from './class-project'
import { addDaysYmd, tokyoToday } from './date'
import type { ErrorKey } from './errors'
import { ANNOUNCEMENT_MAX, TEAM_NAME_MAX, type RosterRow } from './organizer'
import { MILESTONE_MAX, isMilestoneInput } from './planning'
import type { ProjectReport } from './project-report'
import { projectPercent } from './project-stats'
import type { TaskMetric, TaskStatus } from './tasks'
import type { FinishedProjectRow, TeamBoard, TeamBoardSnapshotTask, TeamProjectRow } from './teacher-board'
import { TEAM_SIZE_DEFAULT, isAutoSplitSize, isTeamFull, isTeamSizeLimit } from './team-size'
import type { TeamSummaryRow } from './team-summary'
import { visibleText } from './visible-text'

// The class on /teachers/demo: invented people, and the same rules as the real
// one. Three parts, all pure:
//   1. demoClass()            the class as the page opens
//   2. summaryRows(), …       what the database's functions would answer about
//                             it, in the same shape, so the real screens draw it
//   3. moveStudent(), …       what the teacher's tools do to it
// Nothing is saved or sent: the browser holds the class, and loading the page
// again starts over. When one of the SQL functions named below changes, change
// its twin here.

export type DemoTask = {
  title: string
  ownerId: string | null
  metric: TaskMetric
  unit: string | null
  target: number | null
  status: TaskStatus
  due: string | null
  total: number
  lastLoggedAt: string | null
  doneOn: string | null
  sourceKind: string | null
  inApp: boolean
}
type DemoCheckin = { userId: string; createdAt: string; note: string | null; tasks: TeamBoardSnapshotTask[] }
export type DemoProject = {
  id: string
  teamId: string
  classProjectId: string | null
  title: string
  startDate: string
  deadline: string | null
  every: number
  finishedAt: string | null // null = active
  tasks: DemoTask[]
  checkins: DemoCheckin[]
  links: TeamBoard['links']
  meetings: TeamBoard['meetings']
}
export type DemoClassProject = { id: string; title: string; deadline: string | null; every: number; tasks: ClassProjectTask[] }
export type DemoClass = {
  details: ClassDetails
  closed: boolean
  teamLimit: number
  code: string
  // Everyone's name, also of a student who was taken out of the class: their
  // check-ins stay with the team.
  names: Record<string, string>
  students: string[]
  teams: { id: string; name: string | null; members: string[] }[] // in the order they were made
  projects: DemoProject[] // in the order they were made
  classProjects: DemoClassProject[]
  announcements: { id: string; body: string; created_at: string }[] // newest first
  milestones: { id: string; title: string; due: string; percent: number }[]
  plan: ClassPlanStatus
  nextId: number
}

// ---------------------------------------------------------------- 1. the class

const TEXT = {
  ja: {
    className: '統計学 201',
    university: 'デモ大学',
    term: { spring: '春学期', fall: '秋学期' },
    names: {
      aoi: 'あおい', haruto: 'はると', minami: 'みなみ', sora: 'そら', ren: 'れん',
      yui: 'ゆい', ken: 'けん', hana: 'はな', daichi: 'だいち',
      riku: 'りく', sakura: 'さくら', hinata: 'ひなた', tsumugi: 'つむぎ',
      kaede: 'かえで', itsuki: 'いつき',
    },
    teams: { mikan: 'チームみかん', aozora: 'チームあおぞら', kodama: 'チームこだま' },
    classProject: '最終発表',
    projects: {
      mikan: '最終発表：地域の観光を考える',
      aozora: '最終発表：学食アンケートの分析',
      kodama: '最終発表：通学時間と睡眠の関係',
      interviews: '街の聞き取り調査',
    },
    tasks: {
      topic: 'テーマと構成を決める', notes: '調査メモ', survey: 'アンケートの回答', script: '発表原稿',
      slides: 'スライド', references: '参考文献リスト', rehearsal: 'リハーサル',
      questions: '質問を決める', interviews: '聞き取り', photos: '写真', summary: 'まとめの文章',
    },
    units: { answers: '件', slides: '枚', people: '人', photos: '枚' },
    notes: {
      script: '原稿は8割まで書けました。あとは結論です。',
      notesDone: '調査メモは終わりました。リハーサルの準備を手伝います。',
      survey: '回答が54件になりました。あと6件です。',
      slides: 'スライドは8枚まで。後半の図はこれから入れます。',
      scriptEarly: '構成どおりに書き進めています。',
      slidesEarly: '前半のデザインが決まりました。',
      surveyEarly: '回答が集まってきました。',
      surveyDone: '60件集まりました。集計を始めます。',
      scriptStart: '原稿を書き始めました。来週までに半分が目標です。',
      slidesStart: '表紙と目次ができました。',
      references: '参考文献を集めています。',
      memoStart: 'メモを書き始めました。',
      surveySlow: 'アンケートの質問を直しています。',
      questions: '質問は10個に決めました。',
      interviews: '商店街で5人に話を聞けました。',
      summary: '聞いた話をまとめています。',
    },
    meetings: { rehearsal: 'リハーサルの日程', midCheck: '中間の確認', first: '最初の打ち合わせ', plan: '進め方の相談', roles: '聞き取りの分担' },
    links: { outline: '発表の構成案', form: 'アンケートのフォーム', results: 'アンケートの集計', map: '聞き取りの地図' },
    announcements: {
      check: '来週の授業で中間の確認をします。アンケートの回答を、それまでに集めておいてください。',
      start: '最終発表のプロジェクトを配りました。まず、チームで担当を決めてください。',
    },
    milestones: { half: '中間の確認', script: '原稿の初稿' },
  },
  en: {
    className: 'Statistics 201',
    university: 'Demo University',
    term: { spring: 'Spring', fall: 'Fall' },
    names: {
      aoi: 'Aoi', haruto: 'Haruto', minami: 'Minami', sora: 'Sora', ren: 'Ren',
      yui: 'Yui', ken: 'Ken', hana: 'Hana', daichi: 'Daichi',
      riku: 'Riku', sakura: 'Sakura', hinata: 'Hinata', tsumugi: 'Tsumugi',
      kaede: 'Kaede', itsuki: 'Itsuki',
    },
    teams: { mikan: 'Team Mikan', aozora: 'Team Aozora', kodama: 'Team Kodama' },
    classProject: 'Final presentation',
    projects: {
      mikan: 'Final presentation: Rethinking local tourism',
      aozora: 'Final presentation: Cafeteria survey analysis',
      kodama: 'Final presentation: Commuting time and sleep',
      interviews: 'Interviews around town',
    },
    tasks: {
      topic: 'Choose the topic and outline', notes: 'Research notes', survey: 'Survey answers', script: 'Talk script',
      slides: 'Slides', references: 'Reference list', rehearsal: 'Rehearsal',
      questions: 'Choose the questions', interviews: 'Interviews', photos: 'Photos', summary: 'Written summary',
    },
    units: { answers: 'answers', slides: 'slides', people: 'people', photos: 'photos' },
    notes: {
      script: 'The script is 80% written. Only the conclusion is left.',
      notesDone: 'The research notes are done. I’ll help prepare the rehearsal.',
      survey: 'We have 54 answers now, 6 to go.',
      slides: '8 slides so far. The charts for the second half come next.',
      scriptEarly: 'Writing it up, following our outline.',
      slidesEarly: 'The first half has its design.',
      surveyEarly: 'Answers are coming in.',
      surveyDone: 'All 60 answers are in. Starting on the results.',
      scriptStart: 'Started the script. Half of it by next week is the plan.',
      slidesStart: 'The title and contents slides are ready.',
      references: 'Collecting the references.',
      memoStart: 'Started writing the notes.',
      surveySlow: 'Still fixing the survey questions.',
      questions: 'We settled on 10 questions.',
      interviews: 'Talked to 5 people in the shopping street.',
      summary: 'Writing up what people told us.',
    },
    meetings: { rehearsal: 'Rehearsal date', midCheck: 'Halfway check', first: 'First meeting', plan: 'How we go on', roles: 'Who interviews whom' },
    links: { outline: 'Presentation outline', form: 'Survey form', results: 'Survey results', map: 'Interview map' },
    announcements: {
      check: 'We’ll do the halfway check in next week’s class. Please have your survey answers by then.',
      start: 'The final presentation project is on your boards. Start by deciding who does what.',
    },
    milestones: { half: 'Halfway check', script: 'First draft of the script' },
  },
} as const

type Who = keyof (typeof TEXT)['ja']['names']
type Item = keyof (typeof TEXT)['ja']['tasks']

export const DEMO_FIRST_PROJECT = 'mikan'

// The class as the page opens. Every date is counted from today, so the demo
// never looks abandoned: the class project began three weeks ago and is due in
// two.
export function demoClass(locale: Locale, now: Date = new Date()): DemoClass {
  const x = TEXT[locale]
  const today = tokyoToday(now)
  const day = (offset: number) => addDaysYmd(today, offset)
  // A moment on that Tokyo day.
  const at = (offset: number, time: string) => `${day(offset)}T${time}:00+09:00`
  const term = exampleTerm(today)

  const classTasks: ClassProjectTask[] = [
    { title: x.tasks.topic, metric: 'status', days_before: 28 },
    { title: x.tasks.notes, metric: 'characters', target: 2000, days_before: 18 },
    { title: x.tasks.survey, metric: 'count', unit: x.units.answers, target: 60, days_before: 12 },
    { title: x.tasks.script, metric: 'characters', target: 3000, days_before: 7 },
    { title: x.tasks.slides, metric: 'count', unit: x.units.slides, target: 15, days_before: 5 },
    { title: x.tasks.references, metric: 'status', days_before: 5 },
    { title: x.tasks.rehearsal, metric: 'status', days_before: 2 },
  ]
  // One task of a team, by the day (counted from today) things happened.
  const task = (
    item: Item,
    ownerId: Who | null,
    status: TaskStatus,
    more: { total?: number; logged?: number; doneOn?: number; google?: 'slides' | 'sheet'; inApp?: boolean } = {},
  ): DemoTask => {
    const from = classTasks.find((c) => c.title === x.tasks[item])
    return {
      title: x.tasks[item],
      ownerId,
      metric: from?.metric ?? 'status',
      unit: from?.unit ?? null,
      target: from?.target ?? null,
      due: from?.days_before === undefined ? null : day(14 - from.days_before),
      status,
      total: more.total ?? 0,
      lastLoggedAt: more.logged === undefined ? null : at(more.logged, '00:00'),
      doneOn: more.doneOn === undefined ? null : day(more.doneOn),
      sourceKind: more.google ?? null,
      inApp: more.inApp ?? false,
    }
  }
  // Someone's check-in: a copy of all their tasks with the numbers of that day.
  const checkin = (
    tasks: DemoTask[],
    userId: Who,
    offset: number,
    time: string,
    note: keyof typeof x.notes | null,
    then: Partial<Record<Item, { total?: number; status?: TaskStatus }>> = {},
  ): DemoCheckin => ({
    userId,
    createdAt: at(offset, time),
    note: note === null ? null : x.notes[note],
    tasks: tasks
      .filter((t) => t.ownerId === userId)
      .map((t) => {
        const was = Object.entries(then).find(([item]) => x.tasks[item as Item] === t.title)?.[1]
        return snapshot({ ...t, ...was })
      }),
  })

  const mikan = [
    task('topic', 'aoi', 'done', { doneOn: -15 }),
    task('notes', 'haruto', 'done', { total: 2140, logged: -6, doneOn: -6, inApp: true }),
    task('survey', 'minami', 'doing', { total: 54, logged: -1, google: 'sheet' }),
    task('script', 'aoi', 'doing', { total: 2400, logged: 0, inApp: true }),
    task('slides', 'sora', 'doing', { total: 9, logged: 0, google: 'slides' }),
    task('references', 'ren', 'doing'),
    task('rehearsal', null, 'todo'),
  ]
  const aozora = [
    task('topic', 'yui', 'done', { doneOn: -15 }),
    task('notes', 'ken', 'done', { total: 2080, logged: -5, doneOn: -5 }),
    task('survey', 'hana', 'done', { total: 60, logged: -2, doneOn: -2, google: 'sheet' }),
    task('script', 'daichi', 'doing', { total: 900, logged: -1, inApp: true }),
    task('slides', 'yui', 'doing', { total: 4, logged: -3, google: 'slides' }),
    task('references', 'ken', 'doing'),
    task('rehearsal', null, 'todo'),
  ]
  const kodama = [
    task('topic', 'riku', 'done', { doneOn: -12 }),
    task('notes', 'riku', 'doing', { total: 900, logged: -6, inApp: true }),
    task('survey', 'sakura', 'doing', { total: 8, logged: -8 }),
    task('script', 'hinata', 'todo'),
    task('slides', 'tsumugi', 'todo'),
    task('references', null, 'todo'),
    task('rehearsal', null, 'todo'),
  ]
  // Team Mikan's own project, already finished: one task was late.
  const own = (item: Item, ownerId: Who, doneOn: number, due: number, count?: { metric: TaskMetric; unit?: string; target: number; total: number }): DemoTask => ({
    ...task(item, ownerId, 'done', { doneOn, total: count?.total, logged: count && doneOn }),
    metric: count?.metric ?? 'status',
    unit: count?.unit ?? null,
    target: count?.target ?? null,
    due: day(due),
  })
  const interviews = [
    own('questions', 'aoi', -41, -40),
    own('interviews', 'minami', -31, -32, { metric: 'count', unit: x.units.people, target: 20, total: 22 }),
    own('photos', 'sora', -30, -28, { metric: 'count', unit: x.units.photos, target: 10, total: 10 }),
    own('summary', 'haruto', -27, -27, { metric: 'characters', target: 1500, total: 1630 }),
  ]

  const project = (id: string, teamId: string, title: string, tasks: DemoTask[], more: Partial<DemoProject>): DemoProject => ({
    id,
    teamId,
    classProjectId: 'final',
    title,
    startDate: day(-21),
    deadline: day(14),
    every: 4,
    finishedAt: null,
    tasks,
    checkins: [],
    links: [],
    meetings: [],
    ...more,
  })
  // example.com is reserved for examples, so the links lead nowhere real.
  const link = (title: string) => ({ title, url: 'https://example.com/' })

  return {
    details: { name: x.className, university: x.university, term: `${term.year} ${x.term[term.season]}` },
    closed: false,
    teamLimit: TEAM_SIZE_DEFAULT,
    code: 'K7M3Q9TX',
    names: x.names,
    students: Object.keys(x.names),
    teams: [
      { id: 'team-mikan', name: x.teams.mikan, members: ['aoi', 'haruto', 'minami', 'sora', 'ren'] },
      { id: 'team-aozora', name: x.teams.aozora, members: ['yui', 'ken', 'hana', 'daichi'] },
      { id: 'team-kodama', name: x.teams.kodama, members: ['riku', 'sakura', 'hinata', 'tsumugi'] },
    ],
    projects: [
      project('mikan-interviews', 'team-mikan', x.projects.interviews, interviews, {
        classProjectId: null,
        startDate: day(-45),
        deadline: day(-26),
        finishedAt: at(-25, '18:00'),
        checkins: [
          checkin(interviews, 'haruto', -29, '20:10', 'summary', { summary: { total: 700, status: 'doing' } }),
          checkin(interviews, 'sora', -30, '19:00', null),
          checkin(interviews, 'minami', -33, '18:30', null, { interviews: { total: 18, status: 'doing' } }),
          checkin(interviews, 'aoi', -36, '21:00', null),
          checkin(interviews, 'minami', -38, '18:00', 'interviews', { interviews: { total: 5, status: 'doing' } }),
          checkin(interviews, 'aoi', -41, '19:30', 'questions'),
        ],
        links: [link(x.links.map)],
        meetings: [{ title: x.meetings.roles, status: 'confirmed', duration_minutes: 30, starts_at: at(-39, '17:00') }],
      }),
      // The current round of check-ins began yesterday (every 4 days from the
      // start), and everyone on Team Mikan has shared.
      project('mikan', 'team-mikan', x.projects.mikan, mikan, {
        checkins: [
          checkin(mikan, 'sora', -1, '21:00', 'slides', { slides: { total: 8 } }),
          checkin(mikan, 'minami', -1, '20:30', 'survey'),
          checkin(mikan, 'haruto', -1, '19:10', 'notesDone'),
          checkin(mikan, 'aoi', -1, '18:00', 'script'),
          checkin(mikan, 'ren', -1, '17:20', 'references'),
          checkin(mikan, 'minami', -2, '20:00', 'surveyEarly', { survey: { total: 41 } }),
          checkin(mikan, 'sora', -3, '20:00', 'slidesEarly', { slides: { total: 5 } }),
          checkin(mikan, 'aoi', -4, '19:00', 'scriptEarly', { script: { total: 1200 } }),
          checkin(mikan, 'haruto', -5, '17:00', null),
          checkin(mikan, 'aoi', -8, '18:40', null, { script: { total: 300 } }),
          checkin(mikan, 'minami', -9, '12:20', null, { survey: { total: 12 } }),
        ],
        links: [link(x.links.outline), link(x.links.form)],
        meetings: [
          { title: x.meetings.rehearsal, status: 'open', duration_minutes: 60, starts_at: null },
          { title: x.meetings.midCheck, status: 'confirmed', duration_minutes: 30, starts_at: at(2, '16:30') },
          { title: x.meetings.first, status: 'confirmed', duration_minutes: 60, starts_at: at(-18, '16:30') },
        ],
      }),
      project('aozora', 'team-aozora', x.projects.aozora, aozora, {
        checkins: [
          checkin(aozora, 'daichi', -1, '22:00', 'scriptStart'),
          checkin(aozora, 'hana', -1, '18:10', 'surveyDone'),
          checkin(aozora, 'yui', -1, '12:40', null),
          checkin(aozora, 'yui', -3, '20:20', 'slidesStart'),
          checkin(aozora, 'ken', -4, '19:00', 'references'),
          checkin(aozora, 'hana', -5, '18:00', null, { survey: { total: 38, status: 'doing' } }),
        ],
        links: [link(x.links.results)],
        meetings: [{ title: x.meetings.midCheck, status: 'confirmed', duration_minutes: 30, starts_at: at(3, '13:00') }],
      }),
      project('kodama', 'team-kodama', x.projects.kodama, kodama, {
        checkins: [
          checkin(kodama, 'riku', -7, '23:00', 'memoStart', { notes: { total: 400 } }),
          checkin(kodama, 'sakura', -8, '17:30', 'surveySlow'),
        ],
        meetings: [{ title: x.meetings.plan, status: 'open', duration_minutes: 30, starts_at: null }],
      }),
    ],
    classProjects: [{ id: 'final', title: x.classProject, deadline: day(14), every: 4, tasks: classTasks }],
    announcements: [
      { id: 'check', body: x.announcements.check, created_at: at(-2, '10:15') },
      { id: 'start', body: x.announcements.start, created_at: at(-21, '14:00') },
    ],
    milestones: [
      { id: 'half', title: x.milestones.half, due: day(2), percent: 50 },
      { id: 'script', title: x.milestones.script, due: day(7), percent: 70 },
    ],
    plan: { kind: 'free', term_start: termStartOf(today), term_end: termEndOf(termStartOf(today)), covered_until: termEndOf(termStartOf(today)), free_available: false },
    nextId: 1,
  }
}

function snapshot(t: DemoTask): TeamBoardSnapshotTask {
  return { title: t.title, metric: t.metric, unit: t.unit, target_amount: t.target, status: t.status, total: t.metric === 'status' ? null : t.total }
}

// ------------------------------------------------- 2. what the database answers

// private.teacher_view_since() (0046): earlier check-ins stay hidden.
export const CHECKINS_SINCE = '2026-11-14T12:00:00+09:00'
const shownCheckins = (p: DemoProject) =>
  p.checkins
    .filter((c) => Date.parse(c.createdAt) >= Date.parse(CHECKINS_SINCE))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
const percentOf = (p: DemoProject) =>
  projectPercent(p.tasks.map((t, i) => ({ id: String(i), ownerId: t.ownerId, metric: t.metric, targetAmount: t.target, status: t.status, total: t.total, due: t.due })))
const teamNo = (c: DemoClass, teamId: string) => c.teams.findIndex((t) => t.id === teamId) + 1
const teamOf = (c: DemoClass, userId: string) => c.teams.find((t) => t.members.includes(userId))
// A team's active projects, the one due first on top.
const activeProjects = (c: DemoClass, teamId: string) =>
  c.projects
    .filter((p) => p.teamId === teamId && p.finishedAt === null)
    .sort((a, b) => byText(a.deadline ?? '9999', b.deadline ?? '9999'))

// class_roster() (0036)
export function rosterRows(c: DemoClass): RosterRow[] {
  return c.students
    .map((id) => {
      const team = teamOf(c, id)
      return {
        user_id: id,
        display_name: c.names[id],
        pod_id: team?.id ?? null,
        team_no: team ? teamNo(c, team.id) : null,
        team_name: team?.name ?? null,
        // Shown only to tell two students of one name apart; nobody is here.
        joined_at: '2026-10-01T00:00:00Z',
      }
    })
    .sort((a, b) => (a.team_no ?? 0) - (b.team_no ?? 0) || byText(a.display_name, b.display_name))
}

// class_team_summary() (0045)
export function summaryRows(c: DemoClass, now: Date = new Date()): TeamSummaryRow[] {
  return c.teams.flatMap((team): TeamSummaryRow[] => {
    const base = { team_no: teamNo(c, team.id), members: team.members.length }
    const active = activeProjects(c, team.id)
    if (active.length === 0) {
      return [{ ...base, has_project: false, start_date: null, deadline: null, task_count: 0, percent: 0, last_activity: null, checkins_this_round: 0, project_title: null }]
    }
    return active.map((p) => {
      const round = roundStartFor(p.startDate, p.every, tokyoToday(now))
      const moments = [...p.tasks.map((t) => t.lastLoggedAt), ...p.checkins.map((x) => x.createdAt)].filter((m) => m !== null)
      return {
        ...base,
        has_project: true,
        start_date: p.startDate,
        deadline: p.deadline,
        task_count: p.tasks.length,
        percent: percentOf(p),
        last_activity: moments.sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null,
        checkins_this_round: p.checkins.filter((x) => roundOf(p, x) === round).length,
        project_title: p.title,
      }
    })
  })
}
const roundOf = (p: DemoProject, x: DemoCheckin) => roundStartFor(p.startDate, p.every, tokyoToday(new Date(x.createdAt)))

// organizer_class_teams() (0046)
export function teamProjectRows(c: DemoClass): TeamProjectRow[] {
  return c.teams.flatMap((team) =>
    activeProjects(c, team.id).map((p) => ({
      team_no: teamNo(c, team.id),
      team_name: team.name,
      project_id: p.id,
      project_title: p.title,
      class_project_id: p.classProjectId,
      deadline: p.deadline,
    })),
  )
}

// organizer_finished_projects() (0061)
export function finishedRows(c: DemoClass): FinishedProjectRow[] {
  return c.projects
    .filter((p) => p.finishedAt !== null)
    .map((p) => ({
      team_no: teamNo(c, p.teamId),
      team_name: c.teams.find((t) => t.id === p.teamId)?.name ?? null,
      project_id: p.id,
      project_title: p.title,
      finished_at: p.finishedAt,
    }))
}

// organizer_team_board() (0046)
export function teamBoard(c: DemoClass, projectId: string): TeamBoard | null {
  const p = c.projects.find((x) => x.id === projectId)
  const team = c.teams.find((t) => t.id === p?.teamId)
  if (!p || !team) return null
  const name = (id: string | null) => (id === null ? null : c.names[id])
  return {
    project: { id: p.id, title: p.title, start_date: p.startDate, deadline: p.deadline, status: p.finishedAt === null ? 'active' : 'done' },
    team: { name: team.name, team_no: teamNo(c, team.id), members: team.members.map((id) => c.names[id]).sort(byText) },
    tasks: p.tasks.map((t) => ({
      title: t.title,
      owner: name(t.ownerId),
      metric: t.metric,
      unit: t.unit,
      target_amount: t.target,
      status: t.status,
      due: t.due,
      total: t.metric === 'status' ? null : t.total,
      last_logged_at: t.lastLoggedAt,
      source_kind: t.sourceKind,
      in_app: t.inApp,
    })),
    checkins: shownCheckins(p)
      .slice(0, 40)
      .map((x) => ({ name: name(x.userId), round_start: roundOf(p, x), created_at: x.createdAt, note: x.note, tasks: x.tasks })),
    checkins_since: CHECKINS_SINCE,
    links: p.links,
    meetings: p.meetings,
  }
}

// organizer_project_report() (0061)
export function projectReport(c: DemoClass, projectId: string, now: Date = new Date()): ProjectReport | null {
  const p = c.projects.find((x) => x.id === projectId)
  const team = c.teams.find((t) => t.id === p?.teamId)
  if (!p || !team) return null
  const checkins = shownCheckins(p)
  return {
    class_id: 'demo',
    class_name: c.details.name,
    finished_at: p.finishedAt,
    tasks: p.tasks.map((t) => ({
      title: t.title,
      owner: t.ownerId === null ? null : c.names[t.ownerId],
      metric: t.metric,
      unit: t.unit,
      target_amount: t.target,
      status: t.status,
      due: t.due,
      done_on: t.status === 'done' ? t.doneOn : null,
      total: t.metric === 'status' ? null : t.total,
    })),
    members: [...team.members]
      .sort((a, b) => byText(c.names[a], c.names[b]))
      .map((id) => ({
        name: c.names[id],
        tasks_owned: p.tasks.filter((t) => t.ownerId === id).length,
        tasks_done: p.tasks.filter((t) => t.ownerId === id && t.status === 'done').length,
        checkins: checkins.filter((x) => x.userId === id).length,
      })),
    checkins_total: checkins.length,
    checkins_since: CHECKINS_SINCE,
    meetings_held: p.meetings
      .flatMap((m) => (m.status === 'confirmed' && m.starts_at !== null && Date.parse(m.starts_at) <= now.getTime() ? [{ title: m.title, starts_at: m.starts_at }] : []))
      .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at)),
  }
}

// class_milestone_status() (0038, 0077)
export function milestoneRows(c: DemoClass, now: Date = new Date()) {
  // One per team, its furthest project (0077).
  const best = new Map<number, number>()
  for (const r of summaryRows(c, now)) if (r.has_project) best.set(r.team_no, Math.max(best.get(r.team_no) ?? 0, r.percent))
  const percents = [...best.values()]
  return [...c.milestones]
    .sort((a, b) => byText(a.due, b.due) || byText(a.title, b.title))
    .map((m) => ({
      milestone_id: m.id,
      title: m.title,
      due: m.due,
      target_percent: m.percent,
      teams: percents.length,
      reached: percents.filter((p) => p >= m.percent).length,
    }))
}

// ------------------------------------------------------ 3. what the tools do

export type DemoResult = { next: DemoClass; error: ErrorKey | null }
const ok = (next: DemoClass): DemoResult => ({ next, error: null })
const refuse = (c: DemoClass, error: ErrorKey): DemoResult => ({ next: c, error })

// private.give_class_project() (0045): the team's own copy, once.
function give(c: DemoClass, teamId: string, cp: DemoClassProject, today: string): DemoClass {
  if (c.projects.some((p) => p.teamId === teamId && p.classProjectId === cp.id)) return c
  const deadline = cp.deadline !== null && cp.deadline >= today ? cp.deadline : null
  const dueOf = (t: ClassProjectTask) => {
    if (deadline === null || t.days_before === undefined) return null
    const due = addDaysYmd(deadline, -t.days_before)
    return due < today ? today : due
  }
  const copy: DemoProject = {
    id: `project-${c.nextId}`,
    teamId,
    classProjectId: cp.id,
    title: cp.title,
    startDate: today,
    deadline,
    every: cp.every,
    finishedAt: null,
    tasks: cp.tasks.map((t) => ({
      title: t.title,
      ownerId: null,
      metric: t.metric,
      unit: t.unit ?? null,
      target: t.target ?? null,
      status: 'todo',
      due: dueOf(t),
      total: 0,
      lastLoggedAt: null,
      doneOn: null,
      sourceKind: null,
      inApp: false,
    })),
    checkins: [],
    links: [],
    meetings: [],
  }
  return { ...c, projects: [...c.projects, copy], nextId: c.nextId + 1 }
}

// Leaving a team: their tasks there become 「担当なし」, their numbers stay (0022).
function leave(c: DemoClass, userId: string): DemoClass {
  const from = teamOf(c, userId)
  if (!from) return c
  return {
    ...c,
    teams: c.teams.map((t) => (t.id === from.id ? { ...t, members: t.members.filter((id) => id !== userId) } : t)),
    projects: c.projects.map((p) =>
      p.teamId === from.id ? { ...p, tasks: p.tasks.map((t) => (t.ownerId === userId ? { ...t, ownerId: null } : t)) } : p,
    ),
  }
}
// Joining one: a team that doesn't have the class's projects yet gets them.
function join(c: DemoClass, userId: string, teamId: string, today: string): DemoClass {
  const joined = { ...c, teams: c.teams.map((t) => (t.id === teamId ? { ...t, members: [...t.members, userId] } : t)) }
  return joined.classProjects.reduce((acc, cp) => give(acc, teamId, cp, today), joined)
}
// A team without members is gone, and its projects with it.
function withoutEmptyTeams(c: DemoClass): DemoClass {
  const teams = c.teams.filter((t) => t.members.length > 0)
  const ids = new Set(teams.map((t) => t.id))
  return { ...c, teams, projects: c.projects.filter((p) => ids.has(p.teamId)) }
}

// organizer_move_student() → private.place_student() (0053)
export function moveStudent(c: DemoClass, userId: string, to: string | null, now: Date = new Date()): DemoResult {
  if (!c.students.includes(userId)) return refuse(c, 'organizerNoPod')
  if ((teamOf(c, userId)?.id ?? null) === to) return ok(c)
  const target = c.teams.find((t) => t.id === to)
  if (to !== null && !target) return refuse(c, 'notAllowed')
  if (target && isTeamFull(target.members.length, c.teamLimit)) return refuse(c, 'podFull')
  const left = leave(c, userId)
  return ok(withoutEmptyTeams(to === null ? left : join(left, userId, to, tokyoToday(now))))
}

// organizer_swap_students() (0039), which works between full teams too.
export function swapStudents(c: DemoClass, a: string, b: string, now: Date = new Date()): DemoResult {
  const [teamA, teamB] = [teamOf(c, a), teamOf(c, b)]
  if (!teamA || !teamB || teamA.id === teamB.id) return refuse(c, 'teamSetupInvalid')
  const today = tokyoToday(now)
  return ok(join(join(leave(leave(c, a), b), a, teamB.id, today), b, teamA.id, today))
}

// organizer_create_team() (0053)
export function createTeam(c: DemoClass, name: string, members: string[], now: Date = new Date()): DemoResult {
  if (members.length === 0) return refuse(c, 'teamSetupInvalid')
  if ([...name.trim()].length > TEAM_NAME_MAX) return refuse(c, 'teamNameTooLong')
  if (members.length > c.teamLimit) return refuse(c, 'podFull')
  const id = `team-${c.nextId}`
  const made: DemoClass = { ...c, teams: [...c.teams, { id, name: visibleText(name) || null, members: [] }], nextId: c.nextId + 1 }
  return ok(withoutEmptyTeams(members.reduce((acc, userId) => join(leave(acc, userId), userId, id, tokyoToday(now)), made)))
}

// organizer_auto_split() (0053): shuffled, then round robin.
export function autoSplit(c: DemoClass, size: number, now: Date = new Date(), random: () => number = Math.random): DemoResult {
  if (!isAutoSplitSize(size, c.teamLimit)) return refuse(c, 'teamSetupInvalid')
  const waiting = c.students
    .filter((id) => !teamOf(c, id))
    .map((id) => ({ id, order: random() }))
    .sort((a, b) => a.order - b.order)
    .map((x) => x.id)
  const teams = Math.ceil(waiting.length / size)
  let next = c
  for (let i = 0; i < teams; i++) next = createTeam(next, '', waiting.filter((_, n) => n % teams === i), now).next
  return ok(next)
}

export function renameTeam(c: DemoClass, teamId: string, name: string): DemoResult {
  if ([...name.trim()].length > TEAM_NAME_MAX) return refuse(c, 'teamNameTooLong')
  return ok({ ...c, teams: c.teams.map((t) => (t.id === teamId ? { ...t, name: visibleText(name) || null } : t)) })
}

export function setTeamSizeLimit(c: DemoClass, limit: number): DemoResult {
  return isTeamSizeLimit(limit) ? ok({ ...c, teamLimit: limit }) : refuse(c, 'teamSizeInvalid')
}

// organizer_remove_student() (0064)
export function removeStudent(c: DemoClass, userId: string): DemoResult {
  if (!c.students.includes(userId)) return refuse(c, 'studentNotInClass')
  const left = withoutEmptyTeams(leave(c, userId))
  return ok({ ...left, students: left.students.filter((id) => id !== userId) })
}

const ANNOUNCEMENTS_PER_DAY = 10 // 0070
export function postAnnouncement(c: DemoClass, body: string, now: Date = new Date()): DemoResult {
  const text = visibleText(body)
  if (!text) return refuse(c, 'announcementRequired')
  if ([...text].length > ANNOUNCEMENT_MAX) return refuse(c, 'announcementTooLong')
  const today = tokyoToday(now)
  if (c.announcements.filter((a) => tokyoToday(new Date(a.created_at)) === today).length >= ANNOUNCEMENTS_PER_DAY) return refuse(c, 'announcementDailyLimit')
  return ok({ ...c, announcements: [{ id: `news-${c.nextId}`, body: text, created_at: now.toISOString() }, ...c.announcements], nextId: c.nextId + 1 })
}
export function deleteAnnouncement(c: DemoClass, id: string): DemoResult {
  return ok({ ...c, announcements: c.announcements.filter((a) => a.id !== id) })
}

export function addMilestone(c: DemoClass, title: string, due: string, percent: number): DemoResult {
  if (!isMilestoneInput(title, due, percent)) return refuse(c, 'milestoneInvalid')
  if (c.milestones.length >= MILESTONE_MAX) return refuse(c, 'milestoneLimit')
  return ok({ ...c, milestones: [...c.milestones, { id: `goal-${c.nextId}`, title: visibleText(title), due, percent }], nextId: c.nextId + 1 })
}
export function deleteMilestone(c: DemoClass, id: string): DemoResult {
  return ok({ ...c, milestones: c.milestones.filter((m) => m.id !== id) })
}

// add_class_project() / update_class_project() (0045): a new one goes to every
// team at once; a change is for what teams get from now on.
export function saveClassProject(
  c: DemoClass,
  id: string | null,
  value: Omit<DemoClassProject, 'id'>,
  now: Date = new Date(),
): DemoResult {
  if (id !== null) return ok({ ...c, classProjects: c.classProjects.map((p) => (p.id === id ? { ...value, id } : p)) })
  if (c.classProjects.length >= CLASS_PROJECTS_MAX) return refuse(c, 'classProjectsFull')
  const added: DemoClassProject = { ...value, id: `class-project-${c.nextId}` }
  const next = { ...c, classProjects: [...c.classProjects, added], nextId: c.nextId + 1 }
  return ok(next.teams.reduce((acc, team) => give(acc, team.id, added, tokyoToday(now)), next))
}
// The teams keep the copies they were given.
export function deleteClassProject(c: DemoClass, id: string): DemoResult {
  return ok({
    ...c,
    classProjects: c.classProjects.filter((p) => p.id !== id),
    projects: c.projects.map((p) => (p.classProjectId === id ? { ...p, classProjectId: null } : p)),
  })
}
