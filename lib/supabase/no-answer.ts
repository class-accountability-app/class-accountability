import { isAuthRetryableFetchError, type AuthError, type SupabaseClient } from '@supabase/supabase-js'

// An answer that never came says nothing (2027-01-02). supabase-js hands back
// "no user" and "no rows" when Supabase is down for a moment too. Read as they
// stand, a page sent people who were logged in to /login, which clears the
// writing and the entries still waiting on that device, or told a student that
// they aren't in any class. So these cases are told apart here, and a page that
// got no answer shows app/error.tsx: 「うまく表示できませんでした」 and a button.

export class NoAnswer extends Error {
  constructor(from: string, status: number | undefined, code?: string) {
    super(`no answer from ${from} (status ${status || 'none'}${code ? `, ${code}` : ''})`)
    this.name = 'NoAnswer'
  }
}

// No connection, an outage, or too many questions at once. A login that is
// really over is a 400, 401, 403 or "session missing".
export function loginUnknown(error: AuthError | null): boolean {
  if (!error) return false
  // AuthUnknownError: an answer that isn't from Supabase Auth at all.
  return isAuthRetryableFetchError(error) || error.status === 429 || error.name === 'AuthUnknownError'
}

type Answer = { error: { code?: string } | null; status: number }

// A refusal (RLS, a rule of ours) is an answer, and so is a function that
// isn't there yet (404): those pages leave the part out.
export function databaseSilent({ error, status }: Answer): boolean {
  return error !== null && (status === 0 || status === 429 || status >= 500)
}

// Waiting for the query throws instead of handing over a silent answer.
function heard<Query extends PromiseLike<unknown>>(query: Query, from: string): Query {
  const wait = query.then.bind(query) as PromiseLike<Answer>['then']
  const then: PromiseLike<Answer>['then'] = (done, failed) =>
    wait((answer) => {
      if (databaseSilent(answer)) throw new NoAnswer(from, answer.status, answer.error?.code)
      return answer
    }).then(done, failed)
  return Object.assign(query, { then })
}

// auth.getUser() throws when nobody can tell whether the person is logged in.
export function hearLogin<Client extends SupabaseClient>(supabase: Client): Client {
  const getUser = supabase.auth.getUser.bind(supabase.auth)
  supabase.auth.getUser = async (jwt) => {
    const answer = await getUser(jwt)
    if (loginUnknown(answer.error)) throw new NoAnswer('the login', answer.error?.status)
    return answer
  }
  return supabase
}

// Every read throws when the database didn't answer. For pages, which only read.
export function hearDatabase<Client extends SupabaseClient>(supabase: Client): Client {
  const from = supabase.from.bind(supabase)
  supabase.from = ((table: string) => {
    const query = from(table)
    const select = query.select.bind(query) as (...args: unknown[]) => PromiseLike<unknown>
    return Object.assign(query, { select: (...args: unknown[]) => heard(select(...args), table) })
  }) as typeof supabase.from
  const rpc = supabase.rpc.bind(supabase) as (...args: unknown[]) => PromiseLike<unknown>
  supabase.rpc = ((name: string, ...rest: unknown[]) => heard(rpc(name, ...rest), name)) as typeof supabase.rpc
  return supabase
}

// For the server's own requests to Supabase. Too many login checks or renewals
// at once (all servers share a few addresses) are answered with 429, which the
// library takes for a dead login and throws away. As a 503 it keeps it.
export const patientFetch: typeof fetch = async (input, init) => {
  const answer = await fetch(input, init)
  if (answer.status !== 429) return answer
  const { pathname, searchParams } = new URL(input instanceof Request ? input.url : input)
  const aboutTheLogin = pathname === '/auth/v1/user' || (pathname === '/auth/v1/token' && searchParams.get('grant_type') === 'refresh_token')
  return aboutTheLogin ? new Response(answer.body, { status: 503, headers: answer.headers }) : answer
}
