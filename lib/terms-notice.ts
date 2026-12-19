// The one-time 利用規約 notice on Home (2026-12-19): everyone who signed up
// before the terms existed is told once that they apply from 1 January 2027.
// Accounts made after the login page's consent line agreed there, so the
// notice stops being shown a while after the terms take effect.

export const TERMS_EFFECTIVE = '2027-01-01'
export const TERMS_NOTICE_UNTIL = '2027-03-31'

// today: a Tokyo YYYY-MM-DD (tokyoToday in lib/date.ts).
export function showTermsNotice(today: string): boolean {
  return today <= TERMS_NOTICE_UNTIL
}
