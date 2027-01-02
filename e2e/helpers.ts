import { execFileSync } from 'node:child_process'
import { test as base, expect, type Locator, type Page } from '@playwright/test'
import { createTranslator } from 'next-intl'
import en from '../messages/en.json'
import ja from '../messages/ja.json'
import { axeProblems } from '../scripts/lib/axe.mjs'
import { LOGIN_CODE } from './settings.mjs'

export { expect }

// The app's own words, by key: a changed wording doesn't break a test, and
// the same test runs in both languages.
export type Words = (key: string, values?: Record<string, string | number>) => string

function wordsFor(locale: string | undefined): Words {
  // A key that isn't there stops the test instead of looking for its name.
  const onError = (error: Error) => {
    throw error
  }
  const translate = locale?.startsWith('ja')
    ? createTranslator({ locale: 'ja', messages: ja, onError })
    : createTranslator({ locale: 'en', messages: en, onError })
  return translate as unknown as Words
}

// One made-up person in their own browser, already past login and the
// welcome screens.
export type Person = { name: string; email: string; page: Page }

type Fixtures = {
  t: Words
  // A browser of its own, logged out. Any crash in the page or error page
  // from the server fails the test, whatever the test was looking at.
  newBrowser: () => Promise<Page>
  // A new account that arrives at `path` and says who it is on the way.
  // `invited` = the path is a class or team link, so nobody asks for a role.
  // The account counts as an old one (January 2026) unless `today`.
  signUp: (name: string, options?: { path?: string; teacher?: boolean; invited?: 'class' | 'team'; today?: boolean }) => Promise<Person>
}

// While a page loads, React holds streamed content in hidden <div id="S:…">
// boxes until it is in place, and for a moment the same words can be in the
// page twice (one of them never visible to anyone). Opening or reloading a
// page here waits until no box holds text (the not-found page leaves an empty
// one), so a test sees what a person sees.
const settled = (page: Page) =>
  page.waitForFunction(() => [...document.querySelectorAll('[hidden][id^="S:"]')].every((box) => !box.textContent))

function loadsCompletely(page: Page) {
  const goto = page.goto.bind(page)
  const reload = page.reload.bind(page)
  page.goto = async (...args) => {
    const response = await goto(...args)
    await settled(page)
    return response
  }
  page.reload = async (...args) => {
    const response = await reload(...args)
    await settled(page)
    return response
  }
}

// Stands in for Cloudflare's script: like the real one it draws a widget and
// calls back with a token that works once. 'asks' wants a tap first.
export const botCheckScript = (asks = false) => `
  window.turnstile = {
    render(box, options) {
      const pass = () => options.callback('made-up-token-' + crypto.randomUUID())
      if (!${asks}) { setTimeout(pass); return 'widget' }
      const tap = document.createElement('button')
      tap.type = 'button'
      tap.textContent = 'I am human'
      tap.onclick = pass
      box.append(tap)
      setTimeout(() => options['before-interactive-callback']())
      return 'widget'
    },
    remove() { for (const b of document.querySelectorAll('button')) if (b.textContent === 'I am human') b.remove() },
  }`

// Pages on which the server may fail, because the test told it to.
const inOutage = new WeakSet<Page>()

// Supabase's login or its database doesn't answer this person any more, until
// it is called with null.
export async function outage(person: Person, of: 'login' | 'database' | null): Promise<void> {
  if (of) inOutage.add(person.page)
  const answer = await fetch(`http://127.0.0.1:${process.env.STAND_IN_PORT}/outage?${new URLSearchParams({ email: person.email, of: of ?? '' })}`)
  expect(answer.status).toBe(204)
}

export const test = base.extend<Fixtures>({
  t: async ({ locale }, provide) => {
    await provide(wordsFor(locale))
  },

  newBrowser: async ({ browser }, provide) => {
    const problems: string[] = []
    const pages: Page[] = []
    await provide(async () => {
      const context = await browser.newContext()
      await context.route('https://challenges.cloudflare.com/**', (route) =>
        route.fulfill({ contentType: 'text/javascript', body: botCheckScript() })
      )
      const page = await context.newPage()
      loadsCompletely(page)
      page.on('pageerror', (error) => problems.push(`${page.url()}: ${error.message}`))
      // Also anything the Content-Security-Policy would block. The policy only
      // reports for now (lib/security-headers.ts), so nobody would notice.
      page.on('console', (message) => {
        if (message.text().includes('Content Security Policy')) problems.push(`${page.url()}: ${message.text()}`)
      })
      page.on('response', (response) => {
        if (response.status() >= 500 && !inOutage.has(page)) problems.push(`${response.status()} ${response.request().method()} ${response.url()}`)
      })
      pages.push(page)
      return page
    })
    await Promise.all(pages.map((page) => page.context().close()))
    expect(problems, 'errors in the browser or from the server').toEqual([])
  },

  signUp: async ({ newBrowser, t }, provide) => {
    await provide(async (name, { path = '/', teacher = false, invited, today = false } = {}) => {
      const page = await newBrowser()
      const email = `${today ? 'today-' : ''}${crypto.randomUUID()}@example.com`
      await page.goto(`/login?next=${encodeURIComponent(path)}`)
      await logIn(page, t, email)
      await page.waitForURL((url) => url.pathname !== '/login')
      await settled(page)
      if (!invited) {
        await page.getByRole('link', { name: t(`welcome.role.${teacher ? 'teacher' : 'student'}.title`) }).click()
      }
      await page.getByLabel(t('welcome.label'), { exact: true }).fill(name)
      await button(page, t(invited === 'class' ? 'welcome.join' : teacher ? 'welcome.teacher.submit' : 'welcome.submit')).click()
      await page.waitForURL((url) => url.pathname !== '/welcome')
      return { name, email, page }
    })
  },
})

export function button(within: Page | Locator, name: string): Locator {
  return within.getByRole('button', { name, exact: true })
}

// From the login page to whatever comes after it.
export async function logIn(page: Page, t: Words, email: string): Promise<void> {
  await page.getByLabel(t('login.emailLabel')).fill(email)
  await button(page, t('login.submit')).click()
  await page.getByLabel(t('login.codeLabel')).fill(LOGIN_CODE)
  await page.waitForURL((url) => url.pathname !== '/login')
}

// A teacher registers and creates a class; `joinPath` is what students open.
export async function newClass(
  signUp: Fixtures['signUp'],
  t: Words,
  name = 'Statistics 201'
): Promise<{ teacher: Person; classPath: string; joinPath: string }> {
  const teacher = await signUp('Tanaka', { teacher: true })
  const { page } = teacher
  await page.getByLabel(t('classForm.nameLabel')).fill(name)
  await page.getByLabel(t('classForm.universityLabel')).fill('Example University')
  await page.getByLabel(t('classForm.termLabel')).fill('2026')
  await button(page, t('classForm.submit')).click()
  await page.getByRole('main').getByRole('link', { name }).first().click()
  await page.waitForURL(/\/classes\/[0-9a-f-]{36}$/)
  return { teacher, classPath: new URL(page.url()).pathname, joinPath: await joinPathOn(page) }
}

// The class link shown on the page, as a path.
export async function joinPathOn(page: Page): Promise<string> {
  const field = page.locator('#invite input[readonly]')
  await expect(field).toHaveValue(/\/join\/[A-Z0-9]{8}$/)
  return new URL(`http://${(await field.inputValue()).replace(/^https?:\/\//, '')}`).pathname
}

// A student joins by the class link, starts a team and its project. Ends on
// the board; `teamPath` is the link a teammate opens.
export async function newTeam(
  signUp: Fixtures['signUp'],
  t: Words,
  joinPath: string,
  name: string,
  project = 'Final presentation'
): Promise<{ student: Person; teamPath: string }> {
  const student = await signUp(name, { path: joinPath, invited: 'class' })
  const { page } = student
  await button(page, t('pods.createPod')).click()
  await page.waitForURL(/\/project$/)
  await page.getByLabel(t('project.titleLabel')).fill(project)
  await button(page, t('project.startSubmit')).click()
  await expect(page.getByRole('link', { name: t('project.addTask') }).first()).toBeVisible()
  const teamPath = (await page.locator('#team-invite').innerText()).match(/\/team\/[A-Z0-9]{8}/)?.[0]
  expect(teamPath, 'the board shows the team link').toBeTruthy()
  return { student, teamPath: teamPath! }
}

// Puts the project this person started ten days back, due yesterday (Tokyo).
// The app can't do that (a start day never changes, a new deadline is today or
// later), so the throwaway database's superuser does, past the triggers.
export function letDeadlinePass(person: Person): void {
  const changed = asDatabaseOwner(
    person,
    `set session_replication_role = replica;
     with today as (select (now() at time zone 'Asia/Tokyo')::date as day)
     update public.projects set start_date = today.day - 10, checkin_from = today.day - 10, deadline = today.day - 1
     from today where created_by = (select id from auth.users where email = :'email') returning 1;`
  )
  expect(changed, 'one project was moved').toBe('1')
}

// A second project for this person's team, due in five days: sooner than the
// one without a deadline, so the board shows it first. Every project page but
// the first is the teacher's to start (a class project), so the database does.
export function addProject(person: Person, title: string): string {
  const id = asDatabaseOwner(
    person,
    `with today as (select (now() at time zone 'Asia/Tokyo')::date as day)
     insert into public.projects (pairing_id, title, created_by, start_date, deadline)
     select pm.pairing_id, '${title}', u.id, today.day, today.day + 5
     from today, auth.users u join public.pairing_members pm on pm.user_id = u.id where u.email = :'email' returning id;`
  )
  expect(id, 'one project was added').toMatch(/^[0-9a-f-]{36}$/)
  return id
}

// Sets how much of today's allowance this person has used (0070).
export function setUsedToday(person: Person, kind: 'poll' | 'progress', used: number): void {
  asDatabaseOwner(
    person,
    `insert into private.daily_use (kind, user_id, day, used)
     select '${kind}', id, (now() at time zone 'Asia/Tokyo')::date, ${used} from auth.users where email = :'email'
     on conflict (user_id, class_id, kind) do update set day = excluded.day, used = excluded.used;`
  )
}

// Moves the next `count` times of this person's poll three weeks back, so
// they have passed. The app only takes times still to come.
export function letTimesPass(person: Person, count: number): void {
  const moved = asDatabaseOwner(
    person,
    `set session_replication_role = replica;
     update public.meeting_poll_options set starts_at = starts_at - interval '21 days'
     where id in (
       select o.id from public.meeting_poll_options o join public.meeting_polls p on p.id = o.poll_id
       where p.created_by = (select id from auth.users where email = :'email') and o.starts_at > now()
       order by o.starts_at limit ${count}
     ) returning 1;`
  )
  expect(moved.split('\n'), 'the times were moved').toHaveLength(count)
}

// The person's own task was finished `days` days ago.
export function finishedDaysAgo(person: Person, title: string, days: number): void {
  const changed = asDatabaseOwner(
    person,
    `set session_replication_role = replica;
     update public.project_tasks set status = 'done', done_at = now() - interval '${days} days'
     where title = '${title}' and owner_id = (select id from auth.users where email = :'email') returning 1;`
  )
  expect(changed, 'one task was changed').toBe('1')
}

// This page was opened before the last release: the server doesn't know the
// names of its actions any more. The change is made inside the page, so reading
// it again makes it a new one from its very first request.
export async function makePageOld(page: Page): Promise<void> {
  await page.evaluate((unknown) => {
    const real = window.fetch
    window.fetch = (input, init) => {
      const headers = new Headers(init?.headers)
      if (!headers.has('next-action')) return real(input, init)
      headers.set('next-action', unknown)
      return real(input, { ...init, headers })
    }
  }, '40'.padEnd(42, 'a'))
}

export function asDatabaseOwner(person: Person, sql: string): string {
  if (!process.env.E2E_DB) throw new Error('Start this with scripts/test-e2e.sh')
  const args = ['-XAtq', '-v', 'ON_ERROR_STOP=1', '-v', `email=${person.email}`, '-U', 'supabase_admin', '-d', process.env.E2E_DB]
  return execFileSync('psql', args, { encoding: 'utf8', input: sql }).trim()
}

export async function joinTeam(signUp: Fixtures['signUp'], t: Words, teamPath: string, name: string): Promise<Person> {
  const student = await signUp(name, { path: teamPath, invited: 'team' })
  await button(student.page, t('teamJoin.submit')).click()
  await student.page.waitForURL(/\/project$/)
  return student
}

// A task of my own, from the board and back to it.
export async function addTask(
  { page }: Person,
  t: Words,
  task: { title: string; count: { unit: string; goal: number } } | { title: string; characters: { goal: number } }
): Promise<void> {
  await page.getByRole('link', { name: t('project.addTask') }).first().click()
  await page.getByLabel(t('project.newTask.name')).fill(task.title)
  const how = 'count' in task ? 'count' : 'characters'
  await page.locator(`input[name="metric"][value="${how}"]`).check()
  if ('count' in task) await page.getByLabel(t('project.newTask.unit')).fill(task.count.unit)
  await page.getByLabel(t('project.newTask.goal')).fill(String('count' in task ? task.count.goal : task.characters.goal))
  await button(page, t('project.newTask.submit')).click()
  await page.waitForURL(/\/project$/)
  await expect(taskRow(page, task.title)).toBeVisible()
}

// One task on the board, by its title.
export function taskRow(page: Page, title: string): Locator {
  return page.getByRole('listitem').filter({ has: page.getByText(title, { exact: true }) }).last()
}

export async function expectNoSidewaysScroll(page: Page): Promise<void> {
  const { content, screen } = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    screen: document.documentElement.clientWidth,
  }))
  expect(content, `${page.url()} is wider than the screen`).toBeLessThanOrEqual(screen)
}

// Nothing on the page breaks WCAG 2.1 AA as far as axe can tell, in the state
// it is in now. Soft: the test goes on and fails at the end, so one run lists
// the problems of every screen.
export async function expectAccessible(page: Page, screen: string): Promise<void> {
  // Going from page to page, Next.js takes the title away and puts it back a
  // moment later (0.1 s on a slow machine). A page that stays without one fails.
  await expect(page, `${screen} has a title`).toHaveTitle(/\S/)
  expect.soft(await axeProblems(page), `accessibility of ${screen}`).toEqual([])
}
