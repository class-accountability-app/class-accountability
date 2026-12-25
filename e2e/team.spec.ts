import type { Page } from '@playwright/test'
import { addTask, button, expect, joinTeam, newClass, newTeam, taskRow, test } from './helpers'

test('a teammate is shown online and can be nudged from their name', async ({ signUp, t, isMobile }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  const ken = await joinTeam(signUp, t, teamPath, 'Ken')

  const status = ken.page.getByRole('region', { name: t('teamStatus.heading') })
  if (isMobile) await status.locator('summary').click()
  const card = status.getByRole('button', { name: /Yui/ })
  await expect(card, 'Yui has the app open').toContainText(t('teamStatus.openNow'), { timeout: 30_000 })
  await card.click()

  const popup = ken.page.getByRole('dialog', { name: t('nudges.dialogTitle', { name: 'Yui' }) })
  await button(popup, t('nudges.quickHow')).click()
  await button(popup, t('nudges.submit')).click()
  await expect(popup.getByRole('status')).toHaveText(t('nudges.sent'))

  await yui.page.goto('/nudges')
  await expect(yui.page.getByText(t('nudges.quickHow')).first()).toBeVisible()
  await expect(yui.page.getByRole('main').getByText(t('nudgesPage.from', { name: 'Ken' }))).toBeVisible()
})

test('another team and people outside the class never see a team’s project', async ({ signUp, t }) => {
  const { classPath, joinPath } = await newClass(signUp, t)
  const board = `${classPath}/project`
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui', 'Zebra project')
  await addTask(yui, t, { title: 'Zebra poster', count: { unit: 'p', goal: 10 } })
  await taskRow(yui.page, 'Zebra poster').getByRole('link', { name: `${t('project.editTask')} Zebra poster` }).click()
  await yui.page.waitForURL(/\/tasks\/[0-9a-f-]{36}$/)
  const taskPath = new URL(yui.page.url()).pathname

  const { student: mio } = await newTeam(signUp, t, joinPath, 'Mio', 'Their own project')
  const outsider = await signUp('Sora')
  const seesNothing = async (page: Page, asked: string, landsOn: string) => {
    await page.goto(asked)
    await expect(page, `${asked} leads to`).toHaveURL(landsOn)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByText('Zebra')).toHaveCount(0)
    expect(await page.content()).not.toContain('Zebra')
  }
  // A classmate in another team: the task doesn't exist for them, and the
  // class's pages are their own team's.
  await seesNothing(mio.page, taskPath, taskPath)
  await expect(mio.page.getByText(t('notFound.title'))).toBeVisible()
  await seesNothing(mio.page, board, board)
  await seesNothing(mio.page, `${board}/checkins`, `${board}/checkins`)
  await seesNothing(mio.page, classPath, classPath)
  // Someone outside the class gets their own, empty class list.
  await seesNothing(outsider.page, board, '/classes')
  await seesNothing(outsider.page, classPath, '/classes')
  await expect(outsider.page.getByText('Statistics 201')).toHaveCount(0)
})
