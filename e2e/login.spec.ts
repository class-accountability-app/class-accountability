import { LOGIN_CODE } from './settings.mjs'
import { botCheckScript, button, expect, expectAccessible, expectNoSidewaysScroll, joinPathOn, logIn, newClass, newTeam, test } from './helpers'
import { tokyoToday } from '../lib/date'
import { showTermsNotice } from '../lib/terms-notice'

test('the login page asks for agreement to the terms, and Home tells older accounts about them once', async ({ newBrowser, signUp, t }) => {
  const loggedOut = await newBrowser()
  await loggedOut.goto('/login')
  await expect(loggedOut.getByText(t('publicFooter.consent'))).toBeVisible()

  const { page } = await signUp('Yui')
  await page.goto('/')
  await expect(page.getByRole('heading', { name: t('home.greeting', { name: 'Yui' }) })).toBeVisible()
  const notice = page.getByRole('region', { name: t('termsNotice.title') })
  // After 31 March 2027 the notice is no longer shown to anyone.
  if (showTermsNotice(tokyoToday(new Date()), '2026-01-01')) {
    await expect(notice.getByRole('link', { name: t('termsNotice.terms') })).toHaveAttribute('href', '/terms')
    await button(notice, t('termsNotice.ok')).click()
  }
  await expect(notice).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading', { name: t('home.greeting', { name: 'Yui' }) })).toBeVisible()
  await expect(notice).toHaveCount(0)
})

test('Home tells a student once that the teacher can see the team’s board', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { page } = await signUp('Yui', { path: joinPath, invited: 'class' })
  // Opened directly, so the server draws the page first: if the browser drew
  // something else, the error would fail this test (newBrowser in helpers.ts).
  await page.goto('/')
  const notice = page.getByRole('region', { name: t('teacherViewNotice.title') })
  await expect(notice).toBeVisible()
  await button(notice, t('teacherViewNotice.ok')).click()
  await expect(notice).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading', { name: t('home.greeting', { name: 'Yui' }) })).toBeVisible()
  await expect(notice).toHaveCount(0)
})

test('a new account isn’t told about changes from before it', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { page } = await signUp('Yui', { path: joinPath, invited: 'class', today: true })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: t('home.greeting', { name: 'Yui' }) })).toBeVisible()
  await expect(page.getByText(t('nextStep.label'))).toBeVisible()
  await expect(page.getByRole('region', { name: t('termsNotice.title') })).toHaveCount(0)
  await expect(page.getByRole('region', { name: t('teacherViewNotice.title') })).toHaveCount(0)
})

test('a wrong code is refused, the right one logs in, signing out locks the pages again', async ({ newBrowser, t }) => {
  const page = await newBrowser()
  await page.goto('/settings')
  await expect(page, 'logged out: to the login page').toHaveURL(/\/login\?next=%2Fsettings$/)

  await page.getByLabel(t('login.emailLabel')).fill(`${crypto.randomUUID()}@example.com`)
  await button(page, t('login.submit')).click()
  await page.getByLabel(t('login.codeLabel')).fill('000000')
  await expect(page.getByText(t('errors.codeInvalid'))).toBeVisible()
  await page.getByLabel(t('login.codeLabel')).fill(LOGIN_CODE)

  // A new account chooses a name before anything else, then lands where it was going.
  await page.getByRole('link', { name: t('welcome.role.student.title') }).click()
  await page.getByLabel(t('welcome.label'), { exact: true }).fill(' ')
  await button(page, t('welcome.submit')).click()
  await expect(page.getByText(t('errors.displayNameRequired'))).toBeVisible()
  await page.getByLabel(t('welcome.label'), { exact: true }).fill('Yui')
  await button(page, t('welcome.submit')).click()
  await expect(page).toHaveURL(/\/settings$/)
  await expect(page.getByLabel(t('settings.nameLabel'), { exact: true })).toHaveValue('Yui')

  await button(page.getByRole('main'), t('settings.signOut')).click()
  await expect(page).toHaveURL(/\/login$/)
  await expect(page.getByLabel(t('login.emailLabel'))).toBeVisible()
  // The whole address and a 303: iPhone Safari can't follow "/login" alone, and
  // Chromium can. Asked directly, because the browser hides the redirect here.
  const answer = await page.request.post('/auth/signout', { maxRedirects: 0 })
  expect([answer.status(), answer.headers().location]).toEqual([303, new URL('/login', page.url()).href])
  await page.goto('/settings')
  await expect(page).toHaveURL(/\/login/)
})

test('the code can be pasted with one tap, also out of the whole email', async ({ newBrowser, t }) => {
  const page = await newBrowser()
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/login')
  await page.getByLabel(t('login.emailLabel')).fill(`${crypto.randomUUID()}@example.com`)
  await button(page, t('login.submit')).click()
  const code = page.getByLabel(t('login.codeLabel'))
  await expect(code).toHaveAttribute('autocomplete', 'one-time-code')

  await page.evaluate(() => navigator.clipboard.writeText('no code here, 15 minutes'))
  await button(page, t('login.pasteCode')).click()
  await expect(page.getByText(t('login.pasteNothing'))).toBeVisible()
  await expect(code).toBeFocused()
  await expectAccessible(page, 'the code screen')

  await page.evaluate((copied) => navigator.clipboard.writeText(copied), `Your login code\n${LOGIN_CODE}\nExpires in 15 minutes`)
  await button(page, t('login.pasteCode')).click()
  await expect(page, 'six digits log in by themselves').toHaveURL(/\/welcome/)
})

test('a mistyped address is asked about before the code is sent', async ({ newBrowser, t }) => {
  const page = await newBrowser()
  await page.goto('/login')
  const name = crypto.randomUUID()
  const field = page.getByLabel(t('login.emailLabel'))
  const question = page.getByRole('group', { name: `${name}@gmail.com` })

  await field.fill(`${name}@gmaill.com`)
  await button(page, t('login.submit')).click()
  await expect(question).toBeVisible()
  await expect(page.getByLabel(t('login.codeLabel')), 'nothing is sent yet').toHaveCount(0)
  await expectAccessible(page, 'the question about a mistyped address')

  // Correcting it by hand closes the question.
  await field.fill(`${name}@gmaill.co`)
  await expect(question).toHaveCount(0)
  await field.fill(`${name}@gmaill.com`)
  await button(page, t('login.submit')).click()
  await button(question, t('login.typoFix')).click()
  await expect(page.getByLabel(t('login.codeLabel'))).toBeVisible()
  await expect(page.getByText(`${name}@gmail.com`, { exact: true })).toBeVisible()

  // An unusual address can be real: it is used as typed when the student says so.
  await button(page, t('login.changeEmail')).click()
  await field.fill(`${name}@gmaill.com`)
  await button(page, t('login.submit')).click()
  await button(question, t('login.typoKeep')).click()
  await expect(page.getByLabel(t('login.codeLabel'))).toBeVisible()
  await expect(page.getByText(`${name}@gmaill.com`, { exact: true })).toBeVisible()
})

test('logging in again brings a student back to the same team', async ({ newBrowser, signUp, t }) => {
  const { teacher, joinPath } = await newClass(signUp, t)
  expect(await joinPathOn(teacher.page)).toBe(joinPath)
  const { student } = await newTeam(signUp, t, joinPath, 'Yui')
  const board = new URL(student.page.url()).pathname

  const phone = await newBrowser()
  await phone.goto(board)
  await logIn(phone, t, student.email)
  await expect(phone).toHaveURL(board)
  await expect(phone.getByText('Final presentation').first()).toBeVisible()
})

// A class on one campus Wi-Fi shares an address, and Supabase limits requests
// per address. The stand-in has no limits, so the answers are given here.
test('at a login limit, a student reads what is wrong and what to do', async ({ newBrowser, t }) => {
  const page = await newBrowser()
  let answer: { error_code: string; msg: string } | null = null
  await page.route(/\/auth\/v1\/(otp|verify)/, async (route) => {
    if (!answer || route.request().method() === 'OPTIONS') return route.fallback()
    await route.fulfill({ status: 429, headers: { 'access-control-allow-origin': '*' }, json: { code: 429, ...answer } })
  })
  const busy = { error_code: 'over_request_rate_limit', msg: 'Request rate limit reached' }
  await page.goto('/login')
  await page.getByLabel(t('login.emailLabel')).fill(`${crypto.randomUUID()}@example.com`)

  answer = busy
  await button(page, t('login.submit')).click()
  await expect(page.getByText(t('errors.networkBusy'))).toBeVisible()

  answer = { error_code: 'over_email_send_rate_limit', msg: 'email rate limit exceeded' }
  await button(page, t('login.submit')).click()
  await expect(page.getByText(t('errors.loginEmailDown'))).toBeVisible()
  await expectAccessible(page, 'the login page with an error')

  answer = null
  await button(page, t('login.submit')).click()
  await expect(page.getByLabel(t('login.codeLabel'))).toBeVisible()
  answer = busy
  await page.getByLabel(t('login.codeLabel')).fill(LOGIN_CODE)
  await expect(page.getByText(t('errors.networkBusy'))).toBeVisible()
})

// Every login in these tests goes through the stand-in for Cloudflare's check
// (helpers.ts) and needs a new token. Here: when it wants a tap, on a resend,
// and when it can't load.
test('the check for robots asks for a tap when it must, and says so when it fails', async ({ newBrowser, t }) => {
  const page = await newBrowser()
  const script = (body: string | null) =>
    page.route('https://challenges.cloudflare.com/**', (route) =>
      body === null ? route.abort() : route.fulfill({ contentType: 'text/javascript', body })
    )
  const tap = button(page, 'I am human')

  await script(null)
  await page.goto('/login')
  await page.getByLabel(t('login.emailLabel')).fill(`${crypto.randomUUID()}@example.com`)
  await button(page, t('login.submit')).click()
  await expect(page.getByText(t('errors.botCheckFailed'))).toBeVisible()

  await script(botCheckScript(true))
  await button(page, t('login.submit')).click()
  await expect(page.getByText(t('login.botCheck'))).toBeVisible()
  await expectNoSidewaysScroll(page)
  await expectAccessible(page, 'the login page with the check for robots')
  await tap.click()
  await expect(page.getByLabel(t('login.codeLabel'))).toBeVisible()

  // The code can be sent again after a minute, with a token of its own.
  await page.evaluate(() => {
    for (const [key, value] of Object.entries(sessionStorage)) {
      const saved = JSON.parse(value)
      if (saved?.sentAt) sessionStorage.setItem(key, JSON.stringify({ ...saved, sentAt: saved.sentAt - 61_000 }))
    }
  })
  await page.reload()
  await button(page, t('login.resend')).click()
  await tap.click()
  await expect(page.getByText(t('login.resent'))).toBeVisible()
})
