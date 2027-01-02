import { addTask, button, expect, expectAccessible, expectNoSidewaysScroll, joinTeam, newClass, newTeam, taskRow, test } from './helpers'

test('finishing a task by hand is one tap, celebrated once, and can be taken back', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  const { page } = yui
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  await addTask(yui, t, { title: 'Handout', count: { unit: 'p', goal: 5 } })
  const check = (title: string) => page.getByRole('button', { name: t('project.markDone', { title }), exact: true })
  const status = (title: string) => taskRow(page, title).getByLabel(t('project.statusLabel'))
  const card = page.getByText(t('project.done.titleByHand'), { exact: true })

  // The check beside the title.
  await expect(check('Slides')).toHaveAttribute('aria-pressed', 'false')
  await check('Slides').click()
  await expect(card).toBeVisible()
  await expect(page.getByText(t('project.done.team', { done: 1, total: 2 }))).toBeVisible()
  await expect(check('Slides')).toHaveAttribute('aria-pressed', 'true')
  await expect(status('Slides')).toHaveValue('done')
  await expectNoSidewaysScroll(page)
  // The menu is faded and locked while it saves; axe looks once it is done.
  await expect(status('Slides')).toBeEnabled()
  await expectAccessible(page, 'the board with a task just finished')
  await button(page, t('project.done.close')).click()

  // The status menu says the same; the last task finishes the team's list.
  await status('Handout').selectOption('done')
  await expect(card).toBeVisible()
  await expect(page.getByText(t('project.done.teamAll'))).toBeVisible()
  await button(page, t('project.done.close')).click()

  const ken = await joinTeam(signUp, t, teamPath, 'Ken')
  await expect(taskRow(ken.page, 'Slides').getByText(t('project.status.done'), { exact: true })).toBeVisible()

  // Taking it back is the same tap, without a card.
  await check('Slides').click()
  await expect(status('Slides')).toHaveValue('doing')
  await expect(status('Slides')).toBeEnabled()
  await expect(card).toHaveCount(0)
  await page.reload()
  await expect(status('Slides')).toHaveValue('doing')
  await expect(status('Handout')).toHaveValue('done')
})

test('a project finished early has no tick on its summary', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  const { page } = yui
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  await button(taskRow(page, 'Slides'), t('project.log.open')).click()
  await taskRow(page, 'Slides').getByLabel(t('project.log.amountCount', { unit: 'p' })).fill('4')
  await button(taskRow(page, 'Slides'), t('project.log.submit')).click()
  await expect(page.getByText(t('project.log.saved'))).toBeVisible()

  await button(page, t('project.finish.button')).click()
  await button(page, t('project.finish.confirm')).click()
  await page.getByRole('main').getByRole('link', { name: 'Final presentation', exact: true }).click()
  await expect(page.getByText(t('wrapUp.percent', { percent: 40 }), { exact: true })).toBeVisible()
  await expect(page.getByText(/✓/)).toHaveCount(0)
})

test('finishing says what isn’t done, teammates read it on Home, and anyone reopens it', async ({ signUp, t }) => {
  const { classPath, joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  const ken = await joinTeam(signUp, t, teamPath, 'Ken')
  for (const title of ['Slides', 'Handout']) await addTask(yui, t, { title, count: { unit: 'p', goal: 10 } })

  const { page } = yui
  // The board's list of finished projects: there once it is saved.
  const past = page.getByRole('main').getByRole('link', { name: 'Final presentation', exact: true })
  await button(page, t('project.finish.button')).click()
  await expect(page.getByText(t('project.deadlinePassed.openTasks', { count: 2 }))).toBeVisible()
  await button(page, t('project.finish.confirm')).click()
  await expect(past).toBeVisible()
  const title = t('home.finished.title', { title: 'Final presentation' })
  // Not on the device that finished it.
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('region', { name: title })).toHaveCount(0)

  await ken.page.goto('/')
  const note = ken.page.getByRole('region', { name: title })
  await expect(note).toBeVisible()
  await expectNoSidewaysScroll(ken.page)
  await expectAccessible(ken.page, 'Home after a teammate finished the project')
  await note.getByRole('link', { name: t('home.finished.see') }).click()
  await ken.page.waitForURL(/\/history\//)
  await expectNoSidewaysScroll(ken.page)
  await button(ken.page, t('wrapUp.reopen')).click()
  await ken.page.waitForURL(/\/project$/)
  await expect(taskRow(ken.page, 'Slides')).toBeVisible()
  await page.goto(`${classPath}/project`)
  await button(taskRow(page, 'Slides'), t('project.log.open')).click()
  await taskRow(page, 'Slides').getByLabel(t('project.log.amountCount', { unit: 'p' })).fill('4')
  await button(taskRow(page, 'Slides'), t('project.log.submit')).click()
  await expect(page.getByText(t('project.log.saved'))).toBeVisible()

  // Finished again: told again, until わかりました.
  await button(page, t('project.finish.button')).click()
  await button(page, t('project.finish.confirm')).click()
  await expect(past).toBeVisible()
  await ken.page.goto('/')
  await button(note, t('home.finished.ok')).click()
  await expect(note).toHaveCount(0)
  await ken.page.reload()
  await expect(ken.page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(note).toHaveCount(0)
})
