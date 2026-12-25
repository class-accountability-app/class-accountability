import { addTask, button, expect, expectNoSidewaysScroll, joinPathOn, joinTeam, newClass, newTeam, taskRow, test } from './helpers'

test('a teacher follows a team, posts news and never edits the board', async ({ signUp, t }) => {
  const { teacher, joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })

  const { page } = teacher
  await page.reload()
  await expectNoSidewaysScroll(page)
  await page.getByLabel(t('organizer.announceLabel')).fill('Bring your laptop on Friday')
  await button(page, t('organizer.announceSend')).click()
  await expect(button(page, t('organizer.announceDelete'))).toBeVisible()
  await yui.page.reload()
  await expect(yui.page.getByText('Bring your laptop on Friday').first()).toBeVisible()

  await page.getByRole('link', { name: t('teacher.openBoard') }).click()
  await page.waitForURL(/\/teams\//)
  await expect(page.getByText(t('teacherBoard.readOnly'))).toBeVisible()
  await expect(page.getByText('Slides').first()).toBeVisible()
  await expect(page.getByText('Yui').first()).toBeVisible()
  await expect(page.getByRole('link', { name: t('project.addTask') })).toHaveCount(0)
  await expect(button(page, t('project.log.open'))).toHaveCount(0)
  await expectNoSidewaysScroll(page)
})

test('a removed student can’t come back with an old link once the code is new', async ({ signUp, t }) => {
  const { teacher, classPath, joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  const ken = await joinTeam(signUp, t, teamPath, 'Ken')

  const { page } = teacher
  await page.reload()
  await page.getByText(t('classSettings.remove.open')).click()
  await page.getByLabel(t('classSettings.remove.label')).selectOption({ label: 'Ken' })
  await button(page, t('classSettings.remove.ask', { name: 'Ken' })).click()
  await button(page, t('classSettings.remove.confirm')).click()
  await expect(page.getByText(t('classSettings.remove.done', { name: 'Ken' }))).toBeVisible()
  await ken.page.goto(`${classPath}/project`)
  await expect(ken.page).toHaveURL(/\/classes$/)

  await button(page, t('invite.renew.open')).click()
  await button(page, t('invite.renew.confirm')).click()
  await expect(page.getByText(t('invite.renew.done'))).toBeVisible()
  const newPath = await joinPathOn(page)
  expect(newPath).not.toBe(joinPath)

  await ken.page.goto(joinPath)
  await expect(ken.page.getByText(t('join.invalidTitle'))).toBeVisible()
  await ken.page.goto(teamPath)
  await expect(ken.page.getByText(t('teamJoin.invalidTitle'))).toBeVisible()

  // Nothing changed for the one who stayed.
  await yui.page.reload()
  await expect(taskRow(yui.page, 'Slides')).toBeVisible()
})

test('a finished class takes no new students and keeps its boards', async ({ signUp, t }) => {
  const { teacher, joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  const late = await signUp('Sora')

  const { page } = teacher
  await page.reload()
  await button(page, t('classSettings.close.open')).click()
  await button(page, t('classSettings.close.confirm')).click()
  await expect(button(page, t('classSettings.reopen.button'))).toBeVisible()

  await late.page.goto(joinPath)
  await button(late.page, t('join.submit')).click()
  await expect(late.page.getByText(t('errors.classClosed'))).toBeVisible()
  await yui.page.reload()
  await addTask(yui, t, { title: 'Last touches', count: { unit: 'p', goal: 1 } })
})
