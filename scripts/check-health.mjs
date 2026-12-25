// Is Study Pods up? Asks /api/health, and keeps ONE GitHub issue open while
// something is wrong: opened when it breaks (GitHub emails the assignee),
// retitled with a comment when something else breaks, closed when all works again. Run by .github/workflows/health.yml.
//
//   node scripts/check-health.mjs            check the live site
//   node scripts/check-health.mjs --dry-run  only print what it would do
//   FAKE_FAILURE=true                        pretend the site is down (a test)
//
// The issue is public, so it says only which check fails. Names come from
// CHECKS below, never from the answer itself.
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

export const LABEL = 'site-alert'
const URL_TO_CHECK = process.env.HEALTH_URL ?? 'https://www.study-pods.org/api/health'
const TRIES = 3
const WAIT_MS = 30_000
const TIMEOUT_MS = 20_000

// Every check /api/health may report, in words for the issue.
export const CHECKS = {
  database: 'Database',
  jobs: 'Scheduled jobs',
  functions: 'Edge Functions',
  google: 'Google counting',
  push: 'Push notifications',
  background: 'Background checks could not be read',
}

// What one answer means: null = all fine, otherwise the problem in words.
// `answer` is null when nothing came back at all.
export function problemIn(answer) {
  if (!answer) return 'The site does not answer'
  const report = answer.json
  const status = report?.status
  if (answer.httpStatus === 200 && status === 'ok') return null
  if (status === 'failing') {
    const names = Object.entries(CHECKS)
      .filter(([key]) => report.checks?.[key] === 'failing')
      .map(([, name]) => name)
    return names.length > 0 ? `Failing: ${names.join(', ')}` : 'The health check is failing'
  }
  return `The site answers with an error (HTTP ${answer.httpStatus})`
}

export const titleFor = (problem) => `Study Pods: ${problem}`

// One alert at a time: `alert` is the open one ({ number, title }), or null.
export function nextStep(problem, alert) {
  if (!problem) return alert ? 'close' : 'nothing'
  if (!alert) return 'open'
  return alert.title === titleFor(problem) ? 'wait' : 'update'
}

async function ask() {
  try {
    const res = await fetch(URL_TO_CHECK, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) })
    return { httpStatus: res.status, json: await res.json().catch(() => null) }
  } catch {
    return null
  }
}

async function findProblem() {
  if (process.env.FAKE_FAILURE === 'true') return 'This is a test, nothing is wrong'
  let problem = null
  for (let n = 1; n <= TRIES; n++) {
    problem = problemIn(await ask())
    console.log(`Try ${n}: ${problem ?? 'ok'}`)
    if (!problem) return null
    if (n < TRIES) await new Promise((done) => setTimeout(done, WAIT_MS))
  }
  return problem
}

const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' }).trim()

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  const problem = await findProblem()
  const [alert = null] = dryRun
    ? []
    : JSON.parse(gh('issue', 'list', '--label', LABEL, '--state', 'open', '--json', 'number,title'))
  // A test never touches a real alert that is already open.
  const step = process.env.FAKE_FAILURE === 'true' && alert ? 'wait' : nextStep(problem, alert)
  console.log(`Problem: ${problem ?? 'none'}. Open alert: ${alert?.number ?? 'none'}. Next: ${step}`)
  if (dryRun) return

  if (step === 'open') {
    gh('label', 'create', LABEL, '--force', '--color', 'd73a4a', '--description', 'Opened and closed by the health check')
    const body = [
      `**${problem}**`,
      '',
      `Checked: ${URL_TO_CHECK}`,
      `Run: ${process.env.RUN_URL ?? 'on a computer'}`,
      '',
      'What to do: `docs/reference.md`, "Alerts". This issue closes by itself when the check passes again.',
    ].join('\n')
    const assignee = process.env.ALERT_ASSIGNEE
    console.log(
      gh('issue', 'create', '--title', titleFor(problem), '--label', LABEL, '--body', body, ...(assignee ? ['--assignee', assignee] : []))
    )
  } else if (step === 'update') {
    gh('issue', 'edit', String(alert.number), '--title', titleFor(problem))
    gh('issue', 'comment', String(alert.number), '--body', `Now: **${problem}**`)
  } else if (step === 'close') {
    gh('issue', 'close', String(alert.number), '--comment', 'The check passes again.')
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
