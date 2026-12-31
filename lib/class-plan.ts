import { CONTACT_EMAIL } from '@/lib/contact'

// A plan per class and semester (0057). Students never pay: a class without a
// plan keeps working for its members and only stops taking new ones.

// The class plan's price per class and semester, in yen (the author's choice
// of 2026-12-18).
export const CLASS_PLAN_PRICE_YEN = 3000

export const PLAN_KINDS = ['license', 'free', 'paid', 'invoice', 'legacy'] as const
export type PlanKind = (typeof PLAN_KINDS)[number]

// One row of class_plan_status() (dates as YYYY-MM-DD, Tokyo days).
export type ClassPlanStatus = {
  kind: PlanKind | null
  term_start: string
  term_end: string
  covered_until: string | null
  free_available: boolean
}

export function isPlanKind(value: unknown): value is PlanKind {
  return typeof value === 'string' && (PLAN_KINDS as readonly string[]).includes(value)
}

// The 1 April or 1 October a Tokyo day's semester starts on; the same rule as
// public.term_start() in 0057.
export function termStartOf(ymd: string): string {
  const [year, month] = ymd.split('-').map(Number)
  if (month >= 4 && month <= 9) return `${year}-04-01`
  if (month >= 10) return `${year}-10-01`
  return `${year - 1}-10-01`
}

// The last day of the semester that starts on termStart (public.term_end()).
export function termEndOf(termStart: string): string {
  const year = Number(termStart.slice(0, 4))
  return termStart.slice(5) === '04-01' ? `${year}-09-30` : `${year + 1}-03-31`
}

// The semester the 学期 field gives as its example: 2026 秋学期 until the end of
// March 2027, then 2027 春学期.
export function exampleTerm(ymd: string): { year: string; season: 'spring' | 'fall' } {
  const start = termStartOf(ymd)
  return { year: start.slice(0, 4), season: start.slice(5) === '04-01' ? 'spring' : 'fall' }
}

// What the Plan card shows: covered (olive) or not (Hudson), and which ways
// to cover it are offered.
export function planView(status: ClassPlanStatus): {
  covered: boolean
  canUseFree: boolean
  canPay: boolean
} {
  const covered = status.kind !== null
  return { covered, canUseFree: !covered && status.free_available, canPay: !covered }
}

// 請求書での支払いを依頼する: an email to the project with what the invoice
// needs. The teacher sends it themselves; nothing is sent from the app.
export function invoiceRequestHref(subject: string, body: string): string {
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}
