import type { Locale } from '@/i18n/config'

// Every date shown to a user goes through this module. "Today", "yesterday"
// and day counts are Tokyo calendar days, never the server's UTC.
export const APP_TIME_ZONE = 'Asia/Tokyo'

const DAY_MS = 24 * 60 * 60 * 1000
const MINUTE_MS = 60 * 1000
const HOUR_MS = 60 * MINUTE_MS

type DateInput = string | Date

// A bare 'YYYY-MM-DD' (e.g. a deadline column) is a Tokyo calendar date,
// not UTC midnight.
function toDate(value: DateInput): Date {
  if (value instanceof Date) return value
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(`${value}T00:00:00+09:00`)
  return new Date(value)
}

const tokyoYmd = new Intl.DateTimeFormat('en-US', {
  timeZone: APP_TIME_ZONE,
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
})

function tokyoDayNumber(date: Date): number {
  const parts = tokyoYmd.formatToParts(date)
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value)
  return Date.UTC(get('year'), get('month') - 1, get('day')) / DAY_MS
}

// Calendar dates as 'YYYY-MM-DD' strings, for date columns (a project's start
// date, a check-in round). Plain day arithmetic, no time of day.
function ymdToDayNumber(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / DAY_MS
}

function dayNumberToYmd(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10)
}

// The Tokyo calendar day containing `now`, as 'YYYY-MM-DD'.
export function tokyoToday(now: Date = new Date()): string {
  return dayNumberToYmd(tokyoDayNumber(now))
}

// 'YYYY-MM-DD' plus a whole number of days (negative goes back).
export function addDaysYmd(ymd: string, days: number): string {
  return dayNumberToYmd(ymdToDayNumber(ymd) + days)
}

// Whole days from `from` to `to` (positive when `to` is later).
export function daysBetweenYmd(from: string, to: string): number {
  return ymdToDayNumber(to) - ymdToDayNumber(from)
}

// Whole Tokyo calendar days between `value` and `now` (0 = same day).
export function tokyoDaysAgo(value: DateInput, now: Date = new Date()): number {
  return tokyoDayNumber(now) - tokyoDayNumber(toDate(value))
}

// Whole Tokyo calendar days from `now` until `value` (a deadline): 0 on the
// day itself, negative once it has passed.
export function tokyoDaysUntil(value: DateInput, now: Date = new Date()): number {
  return tokyoDayNumber(toDate(value)) - tokyoDayNumber(now)
}

// The days a form may save, the same range as the database's checks (0078). A
// computer's date field takes a year of up to six digits, and a page that meets
// the year 20270 can't be drawn. DAY_RANGE goes on every <input type="date">:
// with a last day, browsers stop after four digits.
export const DAY_RANGE = { min: '2020-01-01', max: '2099-12-31' } as const

// Whether `text` is a real day in that range, as 'YYYY-MM-DD'.
export function isDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || text < DAY_RANGE.min || text > DAY_RANGE.max) return false
  const day = new Date(`${text}T00:00:00Z`)
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === text
}

const TOKYO_OFFSET_MS = 9 * 60 * 60 * 1000

// The start of the Tokyo week containing `now`: Monday 00:00 JST. Tokyo has
// no daylight saving, so a fixed +9 hours is exact.
export function tokyoWeekStart(now: Date = new Date()): Date {
  const day = tokyoDayNumber(now) // days since 1970-01-01 (a Thursday)
  const weekday = (day + 3) % 7 // 0 = Monday … 6 = Sunday
  return new Date((day - weekday) * DAY_MS - TOKYO_OFFSET_MS)
}

// Monday = 0 … Sunday = 6, for the Tokyo day containing `value`.
export function tokyoWeekday(value: DateInput): number {
  return (tokyoDayNumber(toDate(value)) + 3) % 7
}

// 10月2日（金） / Fri, Oct 2
export function formatDateWithWeekday(value: DateInput, locale: Locale): string {
  const date = toDate(value)
  if (locale === 'ja') {
    const weekday = new Intl.DateTimeFormat('ja', { timeZone: APP_TIME_ZONE, weekday: 'short' }).format(date)
    return `${formatDate(date, locale)}（${weekday}）`
  }
  return new Intl.DateTimeFormat('en', {
    timeZone: APP_TIME_ZONE,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(date)
}

// A week grid's column head: 火 / Tue and the day of the month, Tokyo time.
export function formatDayColumn(value: DateInput, locale: Locale): { weekday: string; day: string } {
  const date = toDate(value)
  return {
    weekday: new Intl.DateTimeFormat(locale, { timeZone: APP_TIME_ZONE, weekday: 'short' }).format(date),
    day: new Intl.DateTimeFormat('en', { timeZone: APP_TIME_ZONE, day: 'numeric' }).format(date),
  }
}

// ICU puts a space in Japanese relative times ("8 日前"); Japanese text sets
// the number flush against the unit ("8日前").
function tidy(text: string, locale: Locale): string {
  if (locale === 'ja') return text.replace(/(\d)\s+(?=[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])/gu, '$1')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function relative(locale: Locale, amount: number, unit: Intl.RelativeTimeFormatUnit): string {
  return tidy(new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-amount, unit), locale)
}

// 1月20日 / Jan 20
export function formatDate(value: DateInput, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: APP_TIME_ZONE,
    month: locale === 'ja' ? 'long' : 'short',
    day: 'numeric',
  }).format(toDate(value))
}

// 1月20日, or 2026年12月20日 once that year is over: for days that stay on a page
// for months, like when a project finished or a class was closed.
export function formatPastDate(value: DateInput, locale: Locale, now: Date = new Date()): string {
  const yearOf = (date: Date) => tokyoToday(date).slice(0, 4)
  return yearOf(toDate(value)) === yearOf(now) ? formatDate(value, locale) : formatFullDate(value, locale)
}

// 2026年1月20日 / Jan 20, 2026: for things read long after, like the printed
// project report (0061).
export function formatFullDate(value: DateInput, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: APP_TIME_ZONE,
    year: 'numeric',
    month: locale === 'ja' ? 'long' : 'short',
    day: 'numeric',
  }).format(toDate(value))
}

function formatTime(date: Date, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: APP_TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

// 14:05 / 2:05 PM, Tokyo time (the editor's 保存しました（14:05）).
export function formatClock(value: DateInput, locale: Locale): string {
  return formatTime(toDate(value), locale)
}

// "2026年12月25日 13:05" / "Dec 25, 2026, 1:05 PM": a moment that must still make
// sense years later, e.g. in the copy of my data.
export function formatFullDateTime(value: DateInput, locale: Locale): string {
  const time = formatClock(value, locale)
  return locale === 'ja' ? `${formatFullDate(value, locale)} ${time}` : `${formatFullDate(value, locale)}, ${time}`
}

// 今日 / Today, 昨日 / Yesterday, 8日前 / 8 days ago
export function formatDayAgo(value: DateInput, locale: Locale, now: Date = new Date()): string {
  return relative(locale, Math.max(0, tokyoDaysAgo(value, now)), 'day')
}

// Finer-grained for recent events: 今 / Now, 5分前 / 5 minutes ago,
// 3時間前 / 3 hours ago (same Tokyo day), then falls back to day labels.
export function formatTimeAgo(value: DateInput, locale: Locale, now: Date = new Date()): string {
  const date = toDate(value)
  const diffMs = Math.max(0, now.getTime() - date.getTime())
  if (diffMs < MINUTE_MS) return relative(locale, 0, 'second')
  if (diffMs < HOUR_MS) return relative(locale, Math.floor(diffMs / MINUTE_MS), 'minute')
  if (tokyoDaysAgo(date, now) === 0) return relative(locale, Math.floor(diffMs / HOUR_MS), 'hour')
  return formatDayAgo(date, locale, now)
}

// 今日 21:40 / Today 9:40 PM for today and yesterday, otherwise
// 1月2日 22:10 / Jan 2, 10:10 PM.
export function formatDateTime(value: DateInput, locale: Locale, now: Date = new Date()): string {
  const date = toDate(value)
  const time = formatTime(date, locale)
  const days = tokyoDaysAgo(date, now)
  if (days === 0 || days === 1) {
    return `${formatDayAgo(date, locale, now)} ${time}`
  }
  return locale === 'ja' ? `${formatDate(date, locale)} ${time}` : `${formatDate(date, locale)}, ${time}`
}
