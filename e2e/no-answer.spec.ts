import { addTask, button, expect, expectAccessible, joinTeam, newClass, newTeam, outage, taskRow, test } from './helpers'

// Supabase not answering for a moment says nothing about the person (0077):
// not that the login is over, and not that they have no class or no task.
test('an outage asks to try again, and nobody is sent to the login page', async ({ signUp, t }) => {
  const { classPath, joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  await joinTeam(signUp, t, teamPath, 'Ken')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  const { page } = yui
  const failed = page.getByRole('alert').filter({ hasText: t('errorPage.title') })

  for (const of of ['login', 'database'] as const) {
    for (const path of ['/', `${classPath}/project`, classPath, '/classes']) {
      await outage(yui, of)
      await page.goto(path)
      await expect(failed, `${path} without the ${of}`).toBeVisible()
      await expect(page).toHaveURL(path)
      await expect(page.getByText(t('notFound.title'))).toHaveCount(0)
      if (path === '/') await expectAccessible(page, `Home without the ${of}`)
      // Once it answers again, one tap is enough.
      await outage(yui, null)
      await button(page, t('errorPage.retry')).click()
      await expect(failed).toHaveCount(0)
      await expect(page.getByRole('main').getByRole('heading').first()).toBeVisible()
    }
  }
})

test('an entry typed during an outage is kept and can be sent again', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  const { page } = yui
  const row = taskRow(page, 'Slides')
  await outage(yui, 'login')
  await button(row, t('project.log.open')).click()
  await row.getByLabel(t('project.log.amountCount', { unit: 'p' })).fill('4')
  await button(row, t('project.log.submit')).click()
  await expect(page).toHaveURL(/\/project$/)
  await outage(yui, null)
  await page.reload()
  await expect(taskRow(page, 'Slides').getByText(t('project.valueCount', { total: '4', target: '10', unit: 'p' })).first()).toBeVisible({ timeout: 30_000 })
})
