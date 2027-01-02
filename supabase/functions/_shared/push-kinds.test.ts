import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

// The service worker shows one notification per kind. A kind it doesn't know
// would replace an unread 声かけ, so its list has every kind the function sends.
it('the service worker knows every kind of push', () => {
  const quoted = (text: string | undefined) => (text?.match(/'[a-z_]+'/g) ?? []).map((k) => k.slice(1, -1))
  const sent = quoted(
    readFileSync('supabase/functions/send-nudge-push/index.ts', 'utf8').match(/^ {2}kind: ('[a-z_]+'(?: \| '[a-z_]+')+)$/m)?.[1]
  )
  const known = quoted(readFileSync('public/sw.js', 'utf8').match(/const PUSH_KINDS = \[([^\]]+)\]/)?.[1])
  expect(sent.length).toBeGreaterThan(5)
  // 'morning' is no kind of the queue: several of its rows in one push (0077).
  expect([...known].sort()).toEqual(['nudge', 'morning', ...sent].sort())
})
