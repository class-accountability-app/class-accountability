// "Add to calendar" (feature batch 1) for a confirmed meeting or a task's due
// day: a Google Calendar link and an .ics file (Apple Calendar, Outlook).
// Pure, so it is tested. Times are UTC in both formats; due days are all-day.

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
const day = (ymd: string) => ymd.replace(/-/g, '')

function nextDay(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

export type CalendarEvent =
  | { kind: 'meeting'; title: string; start: Date; minutes: number; url: string; description?: string }
  | { kind: 'due'; title: string; date: string; url: string; description?: string }

function range(e: CalendarEvent): string {
  if (e.kind === 'due') return `${day(e.date)}/${day(nextDay(e.date))}`
  return `${stamp(e.start)}/${stamp(new Date(e.start.getTime() + e.minutes * 60_000))}`
}

export function googleCalendarUrl(e: CalendarEvent): string {
  const p = new URLSearchParams({ action: 'TEMPLATE', text: e.title, dates: range(e), details: e.url })
  return `https://calendar.google.com/calendar/render?${p.toString()}`
}

// RFC 5545 text: escape \ ; , and newlines.
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')

// RFC 5545: a line is at most 75 bytes; a longer one goes on after CRLF and a
// space. Never cut inside a character (Japanese is 3 bytes each in UTF-8).
export function foldLine(line: string): string {
  const out: string[] = []
  let current = ''
  let bytes = 0
  for (const char of line) {
    const size = new TextEncoder().encode(char).length
    if (bytes + size > 75) {
      out.push(current)
      current = ' '
      bytes = 1
    }
    current += char
    bytes += size
  }
  out.push(current)
  return out.join('\r\n')
}

function eventLines(e: CalendarEvent, uid: string, now: Date): string[] {
  const when =
    e.kind === 'due'
      ? // All day, and "free": a due date must not make the day look busy.
        [`DTSTART;VALUE=DATE:${day(e.date)}`, `DTEND;VALUE=DATE:${day(nextDay(e.date))}`, 'TRANSP:TRANSPARENT']
      : [`DTSTART:${stamp(e.start)}`, `DTEND:${stamp(new Date(e.start.getTime() + e.minutes * 60_000))}`]
  return [
    'BEGIN:VEVENT',
    `UID:${uid}@study-pods.org`,
    `DTSTAMP:${stamp(now)}`,
    ...when,
    `SUMMARY:${esc(e.title)}`,
    ...(e.description ? [`DESCRIPTION:${esc(e.description)}`] : []),
    `URL:${e.url}`,
    'END:VEVENT',
  ]
}

const file = (lines: string[]) =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Study Pods//JA', ...lines, 'END:VCALENDAR', ''].map(foldLine).join('\r\n')

// One event, to download.
export function icsFile(e: CalendarEvent, uid: string, now: Date = new Date()): string {
  return file(eventLines(e, uid, now))
}

// A calendar to subscribe to (0062): its name, how often to read it again (a
// wish: Google decides for itself) and any number of events. The uid stays the
// same between reads, so an event that moves is updated, not added twice.
export function icsCalendar(name: string, events: { event: CalendarEvent; uid: string }[], now: Date = new Date()): string {
  return file([
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(name)}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
    ...events.flatMap(({ event, uid }) => eventLines(event, uid, now)),
  ])
}
