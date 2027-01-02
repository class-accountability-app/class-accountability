// "Did you mean gmail.com?" on the login screen. A code sent to a mistyped
// address never arrives, and it leaves an account nobody can open. This only
// asks: the address is never changed or refused without a tap, because an
// unusual domain can be real.

// Where our users' mail lives. Longer names only: with a short one like
// au.com, one letter's difference is too often somebody's real domain.
const COMMON_DOMAINS = [
  'andrew.ac.jp',
  'gmail.com',
  'icloud.com',
  'yahoo.co.jp',
  'yahoo.com',
  'outlook.jp',
  'outlook.com',
  'hotmail.com',
  'hotmail.co.jp',
  'docomo.ne.jp',
  'ezweb.ne.jp',
  'softbank.ne.jp',
  'i.softbank.jp',
]

// Real mail services one letter away from a name above: never questioned.
const REAL_LOOKALIKES = ['mail.com', 'email.com', 'ymail.com']

// What was typed, as an address. A Japanese keyboard types full-width letters
// (ｎａｍｅ＠ｇｍａｉｌ．ｃｏｍ) that look right and that no mail service knows, and
// 「。」 for a dot.
export function typedEmail(raw: string): string {
  return raw.normalize('NFKC').replaceAll('。', '.').trim()
}

// The address the student probably meant, or null when there is nothing to ask.
export function suggestEmail(email: string): string | null {
  const at = email.lastIndexOf('@')
  if (at < 1) return null
  const domain = email.slice(at + 1).toLowerCase()
  if (COMMON_DOMAINS.includes(domain) || REAL_LOOKALIKES.includes(domain)) return null

  const meant =
    // Gmail has one ending only, so gmail.co.jp and gmail.jp are slips too.
    (domain.startsWith('gmail.') ? 'gmail.com' : undefined) ??
    COMMON_DOMAINS.find((known) => isOneSlipAway(domain, known))
  return meant ? `${email.slice(0, at)}@${meant}` : null
}

// One letter too many, missing or wrong, or two neighbours swapped.
function isOneSlipAway(typed: string, known: string): boolean {
  if (Math.abs(typed.length - known.length) > 1) return false
  let i = 0
  while (i < typed.length && typed[i] === known[i]) i++

  if (typed.length > known.length) return typed.slice(i + 1) === known.slice(i)
  if (typed.length < known.length) return typed.slice(i) === known.slice(i + 1)
  if (typed.slice(i + 1) === known.slice(i + 1)) return true
  return typed[i] === known[i + 1] && typed[i + 1] === known[i] && typed.slice(i + 2) === known.slice(i + 2)
}
