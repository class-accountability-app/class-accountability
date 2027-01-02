// Stands in for Supabase in the browser tests (scripts/test-e2e.sh), on this
// machine only: /rest/v1 goes to a real PostgREST over a real Postgres with
// every migration, so the privacy rules are the real ones; /auth/v1 is this
// file. It copies only what the app uses: a code by email, checking the code,
// who am I, and signing out. No email is sent: the code is always the same.
//
// Not here, so not tested: Supabase's own login service and its limits,
// Realtime (the app falls back to asking every 20 seconds), Edge Functions.
import { execFile } from 'node:child_process'
import { createHmac, timingSafeEqual } from 'node:crypto'
import http from 'node:http'
import { promisify } from 'node:util'
import { LOGIN_CODE } from './settings.mjs'

const { STAND_IN_PORT, POSTGREST_PORT, E2E_DB, E2E_JWT_SECRET } = process.env
if (!STAND_IN_PORT || !POSTGREST_PORT || !E2E_DB || !E2E_JWT_SECRET) {
  throw new Error('Start this with scripts/test-e2e.sh')
}
const run = promisify(execFile)

// One value from the database, as its owner. The email is a psql variable,
// quoted by psql.
async function sql(query, email) {
  const child = run('psql', ['-XAtq', '-v', 'ON_ERROR_STOP=1', '-v', `email=${email}`, '-U', 'postgres', '-d', E2E_DB])
  child.child.stdin.end(query)
  return (await child).stdout.trim()
}

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
const sign = (text) => createHmac('sha256', E2E_JWT_SECRET).update(text).digest('base64url')

function makeToken(id, email, exp) {
  const body = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: id, email, role: 'authenticated', aud: 'authenticated', exp })}`
  return `${body}.${sign(body)}`
}

// The claims of a token this file made, or null.
function readToken(header) {
  const [head, claims, signature] = (header ?? '').replace(/^Bearer /, '').split('.')
  if (!signature) return null
  const expected = Buffer.from(sign(`${head}.${claims}`))
  const given = Buffer.from(signature)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null
  return JSON.parse(Buffer.from(claims, 'base64url').toString())
}

const userOf = (id, email) => ({
  id,
  email,
  aud: 'authenticated',
  role: 'authenticated',
  app_metadata: {},
  user_metadata: {},
  // Old accounts, so Home still tells them what changed; `today-…` is new.
  created_at: email.startsWith('today-') ? new Date().toISOString() : '2026-01-01T00:00:00Z',
})

// Like Supabase with the bot check on: a request for a code needs a token, and
// each token works once.
const usedTokens = new Set()

async function auth(path, req, body) {
  if (path === '/otp') {
    const token = body.gotrue_meta_security?.captcha_token
    if (!token?.startsWith('made-up-token-') || usedTokens.has(token)) {
      return [400, { code: 400, error_code: 'captcha_failed', msg: 'captcha protection: request disallowed' }]
    }
    usedTokens.add(token)
    // Like Supabase, the account is made when the code is asked for, so the
    // sign-up trigger (0056) decides here.
    try {
      await sql(
        `insert into auth.users (id, email, aud, role) values (gen_random_uuid(), :'email', 'authenticated', 'authenticated')
         on conflict (email) do nothing;`,
        body.email
      )
    } catch {
      return [500, { code: 500, error_code: 'unexpected_failure', msg: 'Database error saving new user' }]
    }
    return [200, {}]
  }
  if (path === '/verify') {
    const id = body.token === LOGIN_CODE && (await sql(`select id from auth.users where email = :'email';`, body.email))
    if (!id) return [403, { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' }]
    const expires_in = 36000
    const expires_at = Math.floor(Date.now() / 1000) + expires_in
    return [
      200,
      {
        access_token: makeToken(id, body.email, expires_at),
        refresh_token: 'not-used',
        token_type: 'bearer',
        expires_in,
        expires_at,
        user: userOf(id, body.email),
      },
    ]
  }
  if (path === '/user') {
    const claims = readToken(req.headers.authorization)
    return claims ? [200, userOf(claims.sub, claims.email)] : [401, { code: 401, error_code: 'bad_jwt', msg: 'invalid JWT' }]
  }
  if (path === '/logout') return [204, null]
  return [404, { code: 404, msg: `The stand-in has no ${path}` }]
}

// An outage for one person, so that the other tests go on (helpers.ts,
// outage()): 'login' or 'database' answers 503 to whoever is logged in with
// this email. Like the real thing, /auth and /rest fail on their own.
const outages = new Map()

http
  .createServer((req, res) => {
    const { pathname, searchParams } = new URL(req.url, 'http://stand-in')

    if (pathname === '/outage') {
      outages.set(searchParams.get('email'), searchParams.get('of'))
      res.writeHead(204).end()
      return
    }
    const down = outages.size > 0 && outages.get(readToken(req.headers.authorization)?.email)
    if (down && pathname.startsWith(down === 'login' ? '/auth/v1' : '/rest/v1')) {
      res.writeHead(503, { 'content-type': 'text/plain', 'access-control-allow-origin': '*' }).end('down')
      return
    }

    if (pathname.startsWith('/rest/v1')) {
      // Logged out, supabase-js sends the public key as the token too. Supabase
      // reads that as "nobody" (anon); PostgREST would refuse our made-up key.
      const headers = { ...req.headers }
      if (headers.apikey && headers.authorization === `Bearer ${headers.apikey}`) delete headers.authorization
      const forward = http.request(
        { host: '127.0.0.1', port: POSTGREST_PORT, path: req.url.slice('/rest/v1'.length) || '/', method: req.method, headers },
        (answer) => {
          res.writeHead(answer.statusCode, answer.headers)
          answer.pipe(res)
        }
      )
      forward.on('error', () => res.writeHead(502).end())
      req.pipe(forward)
      return
    }

    const headers = {
      'content-type': 'application/json',
      'access-control-allow-origin': '*',
      'access-control-allow-headers': req.headers['access-control-request-headers'] ?? '*',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
    }
    if (req.method === 'OPTIONS' || !pathname.startsWith('/auth/v1')) {
      res.writeHead(req.method === 'OPTIONS' ? 204 : 404, headers).end()
      return
    }
    let raw = ''
    req.on('data', (chunk) => (raw += chunk))
    req.on('end', async () => {
      try {
        const [status, answer] = await auth(pathname.slice('/auth/v1'.length), req, raw ? JSON.parse(raw) : {})
        res.writeHead(status, headers).end(answer ? JSON.stringify(answer) : undefined)
      } catch (error) {
        console.error(pathname, error)
        res.writeHead(500, headers).end('{}')
      }
    })
  })
  .listen(Number(STAND_IN_PORT), '127.0.0.1')
