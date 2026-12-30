import { addTask, button, expect, newClass, newTeam, setUsedToday, taskRow, test } from './helpers'

test('at a daily limit the app says so, and an entry made offline waits for the next day', async ({ signUp, t }) => {
  const { classPath, joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  const { page } = yui
  const mine = taskRow(page, 'Slides')
  const total = (count: string) => mine.getByText(t('project.valueCount', { total: count, target: '10', unit: 'p' })).first()

  setUsedToday(yui, 'progress', 200)
  await button(mine, t('project.log.open')).click()
  await mine.getByLabel(t('project.log.amountCount', { unit: 'p' })).fill('2')
  await button(mine, t('project.log.submit')).click()
  await expect(mine.getByText(t('errors.progressDailyLimit'))).toBeVisible()

  // Without a connection the same entry is kept on the phone. Back online it
  // is refused today, but not thrown away.
  await page.context().setOffline(true)
  await button(mine, t('project.log.submit')).click()
  await expect(mine.getByText(t('project.log.queued'))).toBeVisible()
  const refused = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/project'))
  await page.context().setOffline(false)
  await refused
  await expect(total('0')).toBeVisible()

  setUsedToday(yui, 'progress', 0)
  await page.reload()
  await expect(total('2')).toBeVisible()

  setUsedToday(yui, 'poll', 5)
  await page.goto(`${classPath}/project/meetings/new`)
  await page.getByLabel(t('project.poll.titleLabel')).fill('One more')
  await button(page, t('project.poll.nextWeek')).click()
  const grid = page.getByRole('table').getByRole('button')
  for (const n of [0, 1]) await grid.nth(n).click()
  await button(page, t('project.poll.submit')).click()
  await expect(page.getByText(t('errors.pollDailyLimit'))).toBeVisible()
})
