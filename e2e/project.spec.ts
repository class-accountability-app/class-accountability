import { addTask, button, expect, expectNoSidewaysScroll, joinTeam, newClass, newTeam, taskRow, test } from './helpers'

test('two students share a project: join, log progress, finish a task, check in', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })

  // Logging needs a whole number, then shows up in the total.
  const mine = taskRow(yui.page, 'Slides')
  await button(mine, t('project.log.open')).click()
  await button(mine, t('project.log.submit')).click()
  await expect(mine.getByText(t('errors.logAmountInvalid'))).toBeVisible()
  await mine.getByLabel(t('project.log.amountCount', { unit: 'p' })).fill('4')
  await mine.getByLabel(t('project.log.noteLabel')).fill('a private memo')
  await button(mine, t('project.log.submit')).click()
  await expect(mine.getByText(t('project.valueCount', { total: '4', target: '10', unit: 'p' })).first()).toBeVisible()
  await expectNoSidewaysScroll(yui.page)

  // A teammate joins with the team link: the number is live, the memo is not theirs to see.
  const ken = await joinTeam(signUp, t, teamPath, 'Ken')
  const theirs = taskRow(ken.page, 'Slides')
  await expect(theirs.getByText(t('project.valueCount', { total: '4', target: '10', unit: 'p' })).first()).toBeVisible()
  await expect(button(theirs, t('project.log.open'))).toHaveCount(0)
  await expect(ken.page.getByText('a private memo')).toHaveCount(0)

  // Reaching the goal finishes the task, with a celebration.
  await button(mine, t('project.log.open')).click()
  await mine.getByLabel(t('project.log.amountCount', { unit: 'p' })).fill('6')
  await button(mine, t('project.log.submit')).click()
  await expect(yui.page.getByText(t('project.done.title'))).toBeVisible()
  await ken.page.reload()
  await expect(theirs.getByText(t('project.status.done'), { exact: true })).toBeVisible()

  // The check-in shares the numbers and a line with the team.
  await yui.page.getByRole('link', { name: t('project.checkin.submit') }).first().click()
  await yui.page.getByLabel(t('project.checkin.noteLabel')).fill('Slides are ready')
  await button(yui.page, t('project.checkin.send')).click()
  await yui.page.waitForURL(/\/checkins$/)
  await ken.page.getByRole('link', { name: t('project.checkin.feed') }).first().click()
  await expect(ken.page.getByText('Slides are ready')).toBeVisible()

  // Yui sees that Ken hasn't shared yet, and can say something right there.
  await button(yui.page, t('nudges.openTo', { name: 'Ken' })).click()
  const popup = yui.page.getByRole('dialog', { name: t('nudges.dialogTitle', { name: 'Ken' }) })
  await button(popup, t('nudges.quickHow')).click()
  await button(popup, t('nudges.submit')).click()
  await expect(popup.getByRole('status')).toHaveText(t('nudges.sent'))
  await button(popup, t('nudges.close')).last().click()
  await expect(popup).toBeHidden()

  // Yui fixes the note; Ken sees the new words and can't change them.
  await button(yui.page, t('project.feed.noteEdit')).click()
  await yui.page.getByLabel(t('project.checkin.noteLabel')).fill('Slides are done')
  await button(yui.page, t('project.feed.noteSave')).click()
  await expect(yui.page.getByText(t('project.feed.noteSaved'))).toBeVisible()
  await expect(yui.page.getByText('Slides are done')).toBeVisible()
  await expectNoSidewaysScroll(yui.page)
  await ken.page.reload()
  await expect(ken.page.getByText('Slides are done')).toBeVisible()
  await expect(ken.page.getByText('Slides are ready')).toHaveCount(0)
  await expect(button(ken.page, t('project.feed.noteEdit'))).toHaveCount(0)
  await expectNoSidewaysScroll(ken.page)
})

test('the board starts with the team’s status and my tasks, and the invite is one line once someone has joined', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  const { page } = yui
  const invite = page.locator('#team-invite')
  const send = invite.getByRole('link', { name: t('teamInvite.shareLine') })
  // Alone: the whole card.
  await expect(send).toBeVisible()
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  await joinTeam(signUp, t, teamPath, 'Ken')
  await page.reload()

  // The first screen shows the task, on the phone too.
  const top = await taskRow(page, 'Slides').evaluate((el) => el.getBoundingClientRect().top + window.scrollY)
  expect(top).toBeLessThan(page.viewportSize()!.height)

  const status = await page.getByRole('region', { name: t('teamStatus.heading') }).evaluate((el) => el.getBoundingClientRect().bottom + window.scrollY)
  expect(status, 'who is here comes just above my tasks').toBeLessThan(top)

  await expect(send).toBeHidden()
  await invite.locator('summary').click()
  await expect(send).toBeVisible()

  // Inside the board there is one way back.
  const bar = page.getByRole('navigation', { name: t('classes.classNav') })
  await expect(bar).toBeVisible()
  await page.getByRole('link', { name: t('project.checkin.submit') }).first().click()
  await expect(page.getByRole('link', { name: t('project.back') })).toBeVisible()
  await expect(bar).toHaveCount(0)
})

test('two people editing the same task or project keep each other’s changes', async ({ signUp, t }) => {
  const { classPath, joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  const ken = await joinTeam(signUp, t, teamPath, 'Ken')
  const board = `${classPath}/project`

  // Both have the task open. Yui renames it, Ken sets a new goal.
  const task = await taskRow(yui.page, 'Slides').getByRole('link', { name: `${t('project.editTask')} Slides` }).getAttribute('href')
  for (const { page } of [yui, ken]) {
    await page.goto(task!)
    await expect(page.getByLabel(t('project.newTask.name'), { exact: true })).toHaveValue('Slides')
  }
  await yui.page.getByLabel(t('project.newTask.name'), { exact: true }).fill('Slides and notes')
  await button(yui.page, t('taskEdit.save')).click()
  await yui.page.waitForURL(/\/project$/)
  await ken.page.getByLabel(t('project.newTask.goal'), { exact: true }).fill('20')
  await button(ken.page, t('taskEdit.save')).click()
  await ken.page.waitForURL(/\/project$/)
  await expect(taskRow(ken.page, 'Slides and notes').getByText(t('project.valueCount', { total: '0', target: '20', unit: 'p' })).first()).toBeVisible()

  // And the project: Ken sets a deadline, Yui renames it.
  for (const { page } of [yui, ken]) {
    await page.goto(`${board}/edit`)
    await expect(page.getByLabel(t('project.titleLabel'), { exact: true })).toHaveValue('Final presentation')
  }
  await ken.page.getByLabel(t('project.deadlineLabel'), { exact: true }).fill('2099-03-01')
  await button(ken.page, t('projectEdit.save')).click()
  await ken.page.waitForURL(/\/project$/)
  await yui.page.getByLabel(t('project.titleLabel'), { exact: true }).fill('Final report')
  await button(yui.page, t('projectEdit.save')).click()
  await yui.page.waitForURL(/\/project$/)
  await yui.page.goto(`${board}/edit`)
  await expect(yui.page.getByLabel(t('project.titleLabel'), { exact: true })).toHaveValue('Final report')
  await expect(yui.page.getByLabel(t('project.deadlineLabel'), { exact: true })).toHaveValue('2099-03-01')
})
