// The one-time 利用規約 notice on Home (2026-12-19): everyone who signed up
// before the terms existed is told once that they apply from 1 January 2027.
// Accounts made after the login page's consent line (25 December 2026) agreed
// there, so they aren't told, and the notice ends a while after the terms take
// effect.

export const TERMS_EFFECTIVE = '2027-01-01'
export const TERMS_NOTICE_UNTIL = '2027-03-31'
const CONSENT_LINE_SINCE = '2026-12-25'

// The teacher's view of a team's board (0046). Later accounts never knew it
// any other way; the board and the privacy policy tell them who sees what.
const TEACHER_VIEW_SINCE = '2026-11-14'

// Both days are Tokyo YYYY-MM-DD (tokyoToday in lib/date.ts). Someone who
// signed up on the day of a change may have done so before it, so they are told.
export function showTermsNotice(today: string, signedUp: string): boolean {
  return today <= TERMS_NOTICE_UNTIL && signedUp <= CONSENT_LINE_SINCE
}

export function showTeacherViewNotice(signedUp: string): boolean {
  return signedUp <= TEACHER_VIEW_SINCE
}
