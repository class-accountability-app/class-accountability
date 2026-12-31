import { button, expect, expectNoSidewaysScroll, logIn, test } from './helpers'

// The two landing pages: / for students and /teachers for teachers. Each
// start button leads to that kind of account without asking again.

test('students and teachers have separate pages, and the footer leads from one to the other', async ({ newBrowser, t }) => {
  const page = await newBrowser()
  await page.goto('/')
  await expect(page.getByRole('heading', { name: t('landing.steps.heading') })).toBeVisible()
  await expect(page.getByRole('main').getByRole('link', { name: t('forTeachers.start') })).toHaveCount(0)
  await expectNoSidewaysScroll(page)

  await page.getByRole('contentinfo').getByRole('link', { name: t('publicFooter.teachers') }).click()
  await expect(page).toHaveURL(/\/teachers$/)
  await expect(page.getByRole('heading', { name: t('forTeachers.classLink.heading') })).toBeVisible()
  await expect(page.getByRole('main').getByRole('link', { name: t('landing.hero.cta') })).toHaveCount(0)
  await expectNoSidewaysScroll(page)

  const footer = page.getByRole('contentinfo')
  await expect(footer.getByRole('link', { name: t('publicFooter.teachers') })).toHaveCount(0)
  await footer.getByRole('link', { name: t('publicFooter.students') }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('heading', { name: t('landing.steps.heading') })).toBeVisible()
})

for (const { from, start, final, submit, end } of [
  { from: '/', start: 'landing.hero.cta', final: 'welcome.role.final.student', submit: 'welcome.submit', end: /\/$/ },
  { from: '/teachers', start: 'forTeachers.start', final: 'welcome.role.final.teacher', submit: 'welcome.teacher.submit', end: /\/classes#create-class$/ },
]) {
  test(`the start button on ${from} doesn’t ask who you are`, async ({ newBrowser, t }) => {
    const page = await newBrowser()
    await page.goto(from)
    await page.getByRole('link', { name: t(start) }).first().click()
    await expect(page).toHaveURL(/\/login/)
    await logIn(page, t, `${crypto.randomUUID()}@example.com`)
    await expect(page.getByText(t(final))).toBeVisible()
    await page.getByLabel(t('welcome.label'), { exact: true }).fill('Suzuki')
    await button(page, t(submit)).click()
    await expect(page).toHaveURL(end)
  })
}
