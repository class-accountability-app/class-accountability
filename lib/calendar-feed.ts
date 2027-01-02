import { icsCalendar, type CalendarEvent } from './calendar'

// The calendar subscription (0062). Pure, so it is tested: the URL's shape,
// and turning calendar_feed_events()'s answer into the .ics text.

export type FeedEvent = {
  kind: 'due' | 'meeting' | 'checkin'
  id: string // the task, the poll, or (for a check-in day) the project
  title: string | null // null for a check-in day
  project: string
  // Which project that is (0078); a feed from before doesn't say.
  project_id?: string
  class_id: string
  day: string // 'YYYY-MM-DD', Tokyo
  starts_at: string | null // meetings only
  minutes: number | null
}
export type Feed = { locale: 'ja' | 'en'; events: FeedEvent[] }

// The words come from messages (calendarFeed), in the feed's own language.
export type FeedLabels = {
  name: string
  due: (title: string) => string
  checkin: (project: string) => string
}

const FILE = /^([0-9a-f]{64})\.ics$/

export function feedPath(token: string): string {
  return `/api/calendar/${token}.ics`
}

// '<token>.ics' → the token, or null for anything else.
export function tokenFromFile(file: string): string | null {
  return FILE.exec(file)?.[1] ?? null
}

// Opens the phone's or Mac's own calendar app, asking to subscribe.
export function webcalUrl(url: string): string {
  return url.replace(/^https?:/, 'webcal:')
}

export function feedIcs(feed: Feed, labels: FeedLabels, origin: string, now: Date = new Date()): string {
  const events = feed.events.map((e): { event: CalendarEvent; uid: string } => {
    const board = `${origin}/classes/${e.class_id}/project`
    // A team can have several projects: these open the one the entry is about.
    const itsBoard = e.project_id ? `${board}/open/${e.project_id}` : board
    if (e.kind === 'meeting') {
      return {
        uid: e.id,
        event: {
          kind: 'meeting',
          title: e.title ?? '',
          start: new Date(e.starts_at!),
          minutes: e.minutes ?? 30,
          url: `${board}/meetings/${e.id}`,
          description: e.project,
        },
      }
    }
    if (e.kind === 'checkin') {
      return {
        uid: `checkin-${e.id}-${e.day}`,
        event: { kind: 'due', title: labels.checkin(e.project), date: e.day, url: e.project_id ? `${itsBoard}?to=checkin` : `${board}/checkin` },
      }
    }
    return {
      uid: `due-${e.id}`,
      event: { kind: 'due', title: labels.due(e.title ?? ''), date: e.day, url: itsBoard, description: e.project },
    }
  })
  return icsCalendar(labels.name, events, now)
}
