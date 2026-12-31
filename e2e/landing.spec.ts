import { button, expect, expectNoSidewaysScroll, logIn, test } from './helpers'

// The two landing pages: / for students and /teachers for teachers. Each
// start button leads to that kind of account without asking again.

test('the students’ page and the teachers’ page lead to each other', async ({ newBrowser, t }) => {
  const page = await newBrowser()
  await page.goto('/')
  const pages = page.getByRole('navigation', { name: t('landing.audience.label') })
  const student = pages.getByRole('link', { name: t('landing.audience.student') })
  const teacher = pages.getByRole('link', { name: t('landing.audience.teacher') })
  await expect(student).toHaveAttribute('aria-current', 'page')
  await expectNoSidewaysScroll(page)

  await teacher.click()
  await expect(page).toHaveURL(/\/teachers$/)
  await expect(teacher).toHaveAttribute('aria-current', 'page')
  await expect(student).not.toHaveAttribute('aria-current')
  await expect(page.getByRole('heading', { name: t('forTeachers.classLink.heading') })).toBeVisible()
  await expectNoSidewaysScroll(page)

  await student.click()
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
