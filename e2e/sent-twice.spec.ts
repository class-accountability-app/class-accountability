import type { Page } from '@playwright/test'
import { asDatabaseOwner, button, expect, expectAccessible, joinTeam, newClass, newTeam, test } from './helpers'

// The next save arrives at the server, but its answer is lost on the way back:
// the person reads "this wasn't sent" and presses again (0078).
async function loseNextAnswer(page: Page): Promise<void> {
  let lost = false
  await page.route('**/*', async (route) => {
    if (lost || route.request().method() !== 'POST') return route.fallback()
    lost = true
    await route.fetch()
    await route.abort('connectionreset')
  })
}

test('a save whose answer was lost is saved once when it is sent again', async ({ signUp, t }) => {
  const { teacher, classPath, joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  const ken = await joinTeam(signUp, t, teamPath, 'Ken')
  const { page } = yui
  const notSent = (of: Page) => of.getByText(t('errors.sendFailed'))

  // A task.
  await page.goto(`${classPath}/project/tasks/new`)
  await page.getByLabel(t('project.newTask.name')).fill('Slides')
  await page.locator('input[name="metric"][value="status"]').check()
  await loseNextAnswer(page)
  await button(page, t('project.newTask.submit')).click()
  await expect(notSent(page)).toBeVisible()
  await button(page, t('project.newTask.submit')).click()
  await page.waitForURL(/\/project$/)
  expect(asDatabaseOwner(yui, `select count(*) from public.project_tasks where owner_id = (select id from auth.users where email = :'email');`)).toBe('1')

  // 声かけ: the teammate hears from me once.
  await page.goto(`${classPath}/project/checkins`)
  await button(page, t('nudges.openTo', { name: 'Ken' })).first().click()
  const popup = page.getByRole('dialog', { name: t('nudges.dialogTitle', { name: 'Ken' }) })
  await button(popup, t('nudges.quickHow')).click()
  await loseNextAnswer(page)
  await button(popup, t('nudges.submit')).click()
  await expect(notSent(page)).toBeVisible()
  await button(popup, t('nudges.submit')).click()
  await expect(popup.getByRole('status')).toHaveText(t('nudges.sent'))
  expect(asDatabaseOwner(ken, `select count(*) from public.nudges where to_user_id = (select id from auth.users where email = :'email');`)).toBe('1')

  // The teacher's announcement: one, for a whole class.
  const news = teacher.page.getByLabel(t('organizer.announceLabel'))
  await news.fill('Bring your laptop on Friday')
  await loseNextAnswer(teacher.page)
  await button(teacher.page, t('organizer.announceSend')).click()
  await expect(notSent(teacher.page)).toBeVisible()
  await button(teacher.page, t('organizer.announceSend')).click()
  await expect(news).toHaveValue('')
  const announced = `select count(*) from public.class_announcements where created_by = (select id from auth.users where email = :'email');`
  expect(asDatabaseOwner(teacher, announced)).toBe('1')
  // The same words on purpose, later, are another one.
  await news.fill('Bring your laptop on Friday')
  await button(teacher.page, t('organizer.announceSend')).click()
  await expect(news).toHaveValue('')
  expect(asDatabaseOwner(teacher, announced)).toBe('2')
})

test('when two teammates start the project at once, the second is led to it', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const yui = await signUp('Yui', { path: joinPath, invited: 'class' })
  await button(yui.page, t('pods.createPod')).click()
  await yui.page.waitForURL(/\/project$/)
  const teamPath = (await yui.page.locator('#team-invite').innerText()).match(/\/team\/[A-Z0-9]{8}/)![0]
  const ken = await joinTeam(signUp, t, teamPath, 'Ken')

  // Both have the form open.
  for (const [person, title] of [[yui, 'Poster'], [ken, 'Report']] as const) {
    await person.page.getByLabel(t('project.titleLabel')).fill(title)
  }
  await button(yui.page, t('project.startSubmit')).click()
  await expect(yui.page.getByRole('heading', { level: 1, name: 'Poster' })).toBeVisible()
  await button(ken.page, t('project.startSubmit')).click()
  await expect(ken.page.getByText(t('errors.projectJustStarted'))).toBeVisible()
  await expectAccessible(ken.page, 'a project that a teammate has just started')
  await button(ken.page, t('common.seeProject')).click()
  await expect(ken.page.getByRole('heading', { level: 1, name: 'Poster' })).toBeVisible()
  expect(
    asDatabaseOwner(yui, `select count(*) from public.projects p join public.pairing_members pm on pm.pairing_id = p.pairing_id join auth.users u on u.id = pm.user_id where u.email = :'email';`)
  ).toBe('1')
})
