// The words of a push notification. Lock screens are visible to others, so a
// nudge says only who nudged (or how many nudges came overnight), never the
// memo, a class or progress numbers. A meeting reminder says when, not what;
// a stalled-task or due-tomorrow push names the task (it goes to its owner
// only) but never a number; the check-in-day, poll and announcement pushes name nothing (not
// the poll's title, nor the announcement's words); a new poll names only the
// teammate who started it (0052); a meeting that was fixed, moved or called off
// is told by its time alone (0076, 0077); a task somebody gave you is named, and
// 「困っています」 names only who asks, never the task or the note (0077).
//
// The Edge Function can't read messages/*.json once deployed, so these are a
// copy of their "push" keys; push-text.test.ts fails if the two drift.

export type PushLocale = 'ja' | 'en'

export const PUSH_TEXT = {
  ja: {
    title: 'Study Pods',
    one: '{name}さんから声かけが届きました',
    oneUnknown: '仲間から声かけが届きました',
    many: '夜のあいだに声かけが{count}件届きました',
    meeting: '打ち合わせは{when}からです',
    meetingCheckin: '打ち合わせは{when}からです。その前にチェックインしましょう',
    meetingFixed: '打ち合わせの日時がきまりました：{when}',
    meetingCancelled: '{when}の打ち合わせは、とりやめになりました',
    stalled: '「{task}」が{days}日止まっています。少しだけでも進めてみませんか',
    checkinDue: '今日はチェックインの日です。チームに進み具合を共有しましょう',
    pollVote: '打ち合わせの日程調整が、あなたの回答を待っています',
    announcement: '先生からお知らせが届きました',
    weeklyDigest: '新しい週です。チームのボードで今週の予定を確認しましょう',
    teamInactive: '1週間動きのないチームがあります。クラスのページで確認できます',
    dueSoon: '「{task}」の期限は明日です',
    pollCreated: '{name}さんが打ち合わせの日程調整を始めました。都合を答えましょう',
    pollCreatedUnknown: '打ち合わせの日程調整が始まりました。都合を答えましょう',
    meetingMoved: '打ち合わせの日時が変わりました：{when}',
    morningCheckin: '今日はチェックインの日です',
    morningDue: '明日が期限のタスク：{count}件',
    morningStalled: '3日以上止まっているタスク：{count}件',
    given: '「{task}」の担当になりました',
    givenMany: '{count}件のタスクの担当になりました',
    stuck: '{name}さんがチームに助けを求めています',
    stuckUnknown: 'チームの仲間が助けを求めています',
  },
  en: {
    title: 'Study Pods',
    one: '{name} sent you a nudge',
    oneUnknown: 'A teammate sent you a nudge',
    many: '{count} nudges arrived overnight',
    meeting: 'Your meeting starts {when}',
    meetingCheckin: 'Your meeting starts {when}. Check in before then',
    meetingFixed: 'Your team’s meeting is set for {when}',
    meetingCancelled: 'The meeting on {when} was called off',
    stalled: '“{task}” hasn’t moved for {days} days. Even a little progress helps',
    checkinDue: 'Check-in day: share your progress with your team today',
    pollVote: 'A meeting poll is waiting for your answer',
    announcement: 'Your teacher posted an announcement',
    weeklyDigest: 'A new week: check this week’s plan on your team board',
    teamInactive: 'A team has been quiet for a week. See your class page',
    dueSoon: '“{task}” is due tomorrow',
    pollCreated: '{name} started a meeting poll. Give your times',
    pollCreatedUnknown: 'A meeting poll has started. Give your times',
    meetingMoved: 'Your team’s meeting has moved to {when}',
    morningCheckin: 'Today is check-in day',
    morningDue: 'Tasks due tomorrow: {count}',
    morningStalled: 'Tasks with no progress for 3 days: {count}',
    given: '“{task}” is now your task',
    givenMany: '{count} tasks are now yours',
    stuck: '{name} is asking your team for help',
    stuckUnknown: 'A teammate is asking your team for help',
  },
} as const

const textFor = (locale: string) => (locale === 'en' ? PUSH_TEXT.en : PUSH_TEXT.ja)

// A replacer function, so a value containing "$&" is inserted as typed.
const fill = (template: string, key: string, value: string) => template.replace(`{${key}}`, () => value)

// `count` nudges for one recipient; `name` is the sender's display name when
// there is exactly one. An unknown locale falls back to Japanese.
export function pushText(
  locale: string,
  count: number,
  name: string | null
): { title: string; body: string } {
  const t = textFor(locale)
  let body: string
  if (count > 1) {
    body = fill(t.many, 'count', String(count))
  } else if (name) {
    body = fill(t.one, 'name', name)
  } else {
    body = t.oneUnknown
  }
  return { title: t.title, body }
}

const meetingWhen = {
  ja: new Intl.DateTimeFormat('ja', {
    timeZone: 'Asia/Tokyo',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }),
  en: new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Tokyo',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }),
}

// 「10月8日(木) 16:30」 / "Thu, Oct 8, 4:30 PM", always Tokyo time.
export function meetingWhenText(locale: string, startsAt: Date): string {
  return (locale === 'en' ? meetingWhen.en : meetingWhen.ja).format(startsAt)
}

export function meetingReminderText(
  locale: string,
  startsAt: Date,
  needsCheckin: boolean
): { title: string; body: string } {
  const t = textFor(locale)
  return { title: t.title, body: fill(needsCheckin ? t.meetingCheckin : t.meeting, 'when', meetingWhenText(locale, startsAt)) }
}

// 0076: to everyone in the team except the person who did it.
export function meetingFixedText(locale: string, startsAt: Date): { title: string; body: string } {
  const t = textFor(locale)
  return { title: t.title, body: fill(t.meetingFixed, 'when', meetingWhenText(locale, startsAt)) }
}

export function meetingCancelledText(locale: string, startsAt: Date): { title: string; body: string } {
  const t = textFor(locale)
  return { title: t.title, body: fill(t.meetingCancelled, 'when', meetingWhenText(locale, startsAt)) }
}

export function meetingMovedText(locale: string, startsAt: Date): { title: string; body: string } {
  const t = textFor(locale)
  return { title: t.title, body: fill(t.meetingMoved, 'when', meetingWhenText(locale, startsAt)) }
}

// 0077: to the new owner only. Several tasks at once are one push.
export function taskGivenText(locale: string, tasks: string[]): { title: string; body: string } {
  const t = textFor(locale)
  return { title: t.title, body: tasks.length === 1 ? fill(t.given, 'task', tasks[0]) : fill(t.givenMany, 'count', String(tasks.length)) }
}

// 0077: 「困っています」, to the rest of the team.
export function taskStuckText(locale: string, name: string | null): { title: string; body: string } {
  const t = textFor(locale)
  return { title: t.title, body: name ? fill(t.stuck, 'name', name) : t.stuckUnknown }
}

// 0077: several things in one morning. One thing alone keeps its own words
// (morning.ts chooses).
export function morningText(
  locale: string,
  news: { checkin: boolean; due: number; stalled: number }
): { title: string; body: string } {
  const t = textFor(locale)
  const parts = [
    ...(news.checkin ? [t.morningCheckin] : []),
    ...(news.due > 0 ? [fill(t.morningDue, 'count', String(news.due))] : []),
    ...(news.stalled > 0 ? [fill(t.morningStalled, 'count', String(news.stalled))] : []),
  ]
  return { title: t.title, body: parts.join(locale === 'en' ? '. ' : '。') }
}

export function stalledTaskText(locale: string, task: string, days: number): { title: string; body: string } {
  const t = textFor(locale)
  return { title: t.title, body: fill(fill(t.stalled, 'task', task), 'days', String(days)) }
}

export function checkinDueText(locale: string): { title: string; body: string } {
  const t = textFor(locale)
  return { title: t.title, body: t.checkinDue }
}

export function pollVoteText(locale: string): { title: string; body: string } {
  const t = textFor(locale)
  return { title: t.title, body: t.pollVote }
}

// 0052: a teammate started a poll. Names who started it (as a nudge names its
// sender), never the poll's title.
export function pollCreatedText(locale: string, name: string | null): { title: string; body: string } {
  const t = textFor(locale)
  return { title: t.title, body: name ? fill(t.pollCreated, 'name', name) : t.pollCreatedUnknown }
}

export function announcementText(locale: string): { title: string; body: string } {
  const t = textFor(locale)
  return { title: t.title, body: t.announcement }
}

export function weeklyDigestText(locale: string): { title: string; body: string } {
  const t = textFor(locale)
  return { title: t.title, body: t.weeklyDigest }
}

export function teamInactiveText(locale: string): { title: string; body: string } {
  const t = textFor(locale)
  return { title: t.title, body: t.teamInactive }
}

// 0048: to the task's owner only, the day before it is due.
export function dueSoonText(locale: string, task: string): { title: string; body: string } {
  const t = textFor(locale)
  return { title: t.title, body: fill(t.dueSoon, 'task', task) }
}
