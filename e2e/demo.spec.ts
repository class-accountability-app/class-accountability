import { button, expect, expectNoSidewaysScroll, test } from './helpers'
import { demoClass } from '../lib/demo-class'

// The public demo of the teacher's screens (/teachers/demo). It uses the real
// screens and tools; here: that it works without an account, that what is
// changed shows up on the other pages, and that nothing leaves the browser.
test('anyone can try the teacher’s screens, and nothing is saved or sent', async ({ newBrowser, t, locale }) => {
  const x = demoClass(locale!.startsWith('ja') ? 'ja' : 'en')
  const [mikan, aozora] = x.teams.map((team) => team.name!)
  const page = await newBrowser()
  await page.goto('/teachers')
  await page.getByRole('link', { name: t('forTeachers.demoLink') }).first().click()
  await expect(page).toHaveURL(/\/teachers\/demo$/)
  const banner = page.getByRole('note').filter({ hasText: t('forTeachers.demo.label') })
  await expect(banner).toBeVisible()

  const sent: string[] = []
  page.on('request', (r) => {
    if (r.method() !== 'GET') sent.push(`${r.method()} ${r.url()}`)
  })

  // Every tool of the class page is there, and works on the screen.
  const news = page.getByLabel(t('organizer.announceLabel'))
  await news.fill('Bring your laptop')
  await button(page, t('organizer.announceSend')).click()
  await expect(page.getByText('Bring your laptop')).toBeVisible()
  await expect(news).toHaveValue('')

  const teams = page.getByRole('region', { name: t('organizer.heading') })
  const card = teams.locator('details').filter({ hasText: mikan }).first()
  await card.locator('summary').click()
  await card.getByLabel(t('organizer.moveLabel', { name: x.names.minami })).selectOption({ label: t('organizer.moveTo', { team: aozora }) })
  await button(card, t('organizer.ask.confirmMove')).click()
  await expect(card.getByLabel(t('organizer.moveLabel', { name: x.names.minami }))).toHaveCount(0)
  await button(teams, t('organizer.autoSplit', { count: 2 })).click()
  await expect(teams.locator('details')).toHaveCount(4)
  const progress = page.getByRole('region', { name: t('teacher.title') })
  await expect(progress.getByText(t('teacher.pace.notStarted'))).toBeVisible()
  await expectNoSidewaysScroll(page)

  const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: t('teacher.downloadCsv') }).click()])
  expect(csv.suggestedFilename()).toBe('team-summary.csv')

  // The team's board knows: Minami has left, her numbers stayed.
  await progress.getByRole('link', { name: t('teacher.openBoard') }).first().click()
  await expect(page).toHaveURL(/\/teachers\/demo\/board\?project=mikan$/)
  await expect(page.getByRole('heading', { level: 1, name: x.projects[1].title })).toBeVisible()
  const survey = page.getByRole('region', { name: t('teacherBoard.tasks') }).getByRole('listitem').nth(2)
  await expect(survey).toContainText(t('teacherBoard.noOwner'))
  await expect(survey).toContainText('54')
  await expect(banner).toBeVisible()
  await expectNoSidewaysScroll(page)
  await page.getByRole('navigation', { name: t('teacherBoard.sameProject') }).getByRole('link', { name: aozora }).click()
  await expect(page.getByRole('heading', { level: 1, name: x.projects[2].title })).toBeVisible()
  await expect(page.getByText(x.names.minami).first()).toBeVisible()

  await page.getByRole('link', { name: t('teacherBoard.report') }).click()
  await expect(page).toHaveURL(/\/teachers\/demo\/report\?project=aozora$/)
  await expect(page.getByRole('heading', { name: t('teacherReport.members') })).toBeVisible()
  await expectNoSidewaysScroll(page)
  // On paper it still says that it is made up.
  await page.emulateMedia({ media: 'print' })
  await expect(banner).toBeVisible()
  await expect(button(page, t('teacherReport.print'))).toBeHidden()
  await page.emulateMedia({ media: null })
  await page.getByRole('link', { name: t('teacherReport.back') }).click()
  await page.getByRole('link', { name: t('teacherBoard.back') }).click()
  await expect(page.getByText('Bring your laptop')).toBeVisible()

  expect(sent).toEqual([])
  await page.reload()
  await expect(page.getByText('Bring your laptop')).toHaveCount(0)
  await expect(teams.locator('details')).toHaveCount(3)
})

test('the demo’s class settings close and reopen the class, and never offer to delete it', async ({ newBrowser, t }) => {
  const page = await newBrowser()
  await page.goto('/teachers/demo')
  const invite = page.getByRole('region', { name: t('invite.heading') })
  await expect(invite.getByLabel(t('invite.linkLabel'))).toHaveValue(/K7M3Q9TX/)
  await invite.getByRole('button', { name: t('invite.renew.open') }).click()
  await invite.getByRole('button', { name: t('invite.renew.confirm') }).click()
  await expect(invite.getByText(t('invite.renew.done'))).toBeVisible()
  await expect(invite.getByLabel(t('invite.linkLabel'))).not.toHaveValue(/K7M3Q9TX/)

  await button(page, t('classSettings.close.open')).click()
  await button(page, t('classSettings.close.confirm')).click()
  await expect(invite).toHaveCount(0)
  await button(page, t('classSettings.reopen.button')).click()
  await expect(invite).toBeVisible()
  await expect(button(page, t('classSettings.delete.open'))).toHaveCount(0)

  // A project that only lived in the demo: the page says so.
  await page.goto('/teachers/demo/board?project=project-9')
  await expect(page.getByRole('heading', { name: t('forTeachers.demo.goneTitle') })).toBeVisible()
  await page.getByRole('link', { name: t('teacherBoard.back') }).click()
  await expect(page.getByRole('region', { name: t('teacher.title') })).toBeVisible()
})
