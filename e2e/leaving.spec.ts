import {
  addTask,
  asDatabaseOwner,
  button,
  expect,
  expectAccessible,
  expectNoSidewaysScroll,
  joinTeam,
  newClass,
  newTeam,
  taskRow,
  test,
  type Person,
} from './helpers'

// How many of this person's projects there still are, whoever can see them.
const projectsBy = (person: Person) =>
  asDatabaseOwner(person, `select count(*) from public.projects where created_by = (select id from auth.users where email = :'email');`)

test('the last one in a team is told that the project goes too, before leaving', async ({ signUp, t }) => {
  const { classPath, joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  await yui.page.goto(classPath)
  await expect(yui.page.getByText(t('pods.leaveHintAlone'))).toBeVisible()
  await button(yui.page, t('pods.leavePod')).click()
  await expect(yui.page.getByText(t('pods.leaveConfirmAlone'))).toBeVisible()
  await expectNoSidewaysScroll(yui.page)
  await expectAccessible(yui.page, 'the question before the last one leaves')
  await button(yui.page, t('common.cancel')).click()

  // With Ken it says that the numbers stay. He leaves while Yui's page is open.
  const ken = await joinTeam(signUp, t, teamPath, 'Ken')
  await yui.page.reload()
  await button(yui.page, t('pods.leavePod')).click()
  await expect(yui.page.getByText(t('pods.leaveConfirm'))).toBeVisible()
  await ken.page.goto(classPath)
  await button(ken.page, t('pods.leavePod')).click()
  await button(ken.page, t('pods.leaveYes')).click()
  await expect(ken.page.getByText(t('pods.notInPodTitle'))).toBeVisible()

  // So Yui's first yes deletes nothing: the question is another one now.
  await button(yui.page, t('pods.leaveYes')).click()
  await expect(yui.page.getByText(t('errors.teamOfOne'))).toBeVisible()
  await expect(yui.page.getByText(t('pods.leaveConfirmAlone'))).toBeVisible()
  expect(projectsBy(yui)).toBe('1')
  await button(yui.page, t('pods.leaveYesAlone')).click()
  await expect(yui.page.getByText(t('pods.notInPodTitle'))).toBeVisible()
  expect(projectsBy(yui)).toBe('0')
})

test('the teacher is asked before a move, and the student reads about it on Home', async ({ signUp, t }) => {
  const { teacher, classPath, joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  const { student: mei } = await newTeam(signUp, t, joinPath, 'Mei', 'Survey')
  const ken = await joinTeam(signUp, t, teamPath, 'Ken')
  await addTask(ken, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })

  const { page } = teacher
  await page.goto(classPath)
  const teams = page.getByRole('region', { name: t('organizer.heading') })
  const cards = teams.locator('details')
  const menu = (name: string) => teams.getByLabel(t('organizer.moveLabel', { name }), { exact: true })
  const question = teams.getByRole('group', { name: /Mei|Ken|Yui/ })
  await cards.nth(0).locator('summary').click()
  await cards.nth(1).locator('summary').click()
  const first = t('organizer.teamNo', { n: 1 })
  const second = t('organizer.teamNo', { n: 2 })

  // Choosing only asks. Mei is alone, so her team and its project would go.
  await menu('Mei').focus()
  await menu('Mei').selectOption({ label: t('organizer.moveTo', { team: first }) })
  await expect(question).toHaveAccessibleName(t('organizer.ask.move', { name: 'Mei', team: first }))
  await expect(question).toContainText(t('organizer.ask.bodyAlone', { name: 'Mei', team: second }))
  await expect(menu('Mei')).toBeFocused()
  await expectNoSidewaysScroll(page)
  await expectAccessible(page, 'the question before the last student is moved')
  await button(question, t('common.cancel')).click()
  await expect(question).toHaveCount(0)
  await expect(menu('Mei')).toBeFocused()
  expect(projectsBy(mei)).toBe('1')

  // Ken's team stays without him.
  await menu('Ken').selectOption({ label: t('organizer.moveTo', { team: second }) })
  await expect(question).toContainText(t('organizer.ask.body'))
  await button(question, t('organizer.ask.confirmMove')).click()
  await expect(cards.nth(1).getByLabel(t('organizer.moveLabel', { name: 'Ken' }), { exact: true })).toBeVisible()
  await expect(question).toHaveCount(0)
  await expect(teams.getByRole('heading', { name: t('organizer.heading') })).toBeFocused()

  const note = (person: Person) => person.page.getByRole('region', { name: t('home.teamChange.title') })
  await ken.page.goto('/')
  await expect(note(ken)).toContainText(t('home.teamChange.nowWith', { className: 'Statistics 201', names: 'Mei' }))
  await expect(note(ken)).toContainText(t('home.teamChange.stays'))
  await expect(note(ken)).not.toContainText(t('home.teamChange.texts'))
  await expectNoSidewaysScroll(ken.page)
  await expectAccessible(ken.page, 'Home after the teacher changed the team')
  await button(note(ken), t('home.teamChange.ok')).click()
  await expect(note(ken)).toHaveCount(0)
  await ken.page.reload()
  await expect(ken.page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(note(ken)).toHaveCount(0)
  // Nobody else's team changed.
  await mei.page.goto('/')
  await expect(mei.page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(note(mei)).toHaveCount(0)

  // Now Yui is the last one. Yes takes team and project, and Home says why.
  await menu('Yui').selectOption({ label: t('organizer.removeFromTeam') })
  await expect(question).toContainText(t('organizer.ask.bodyAlone', { name: 'Yui', team: first }))
  await button(teams, t('organizer.ask.confirmRemoveAlone')).click()
  await expect(cards).toHaveCount(1)
  expect(projectsBy(yui)).toBe('0')
  await yui.page.goto('/')
  await expect(note(yui)).toContainText(t('home.teamChange.nowNone', { className: 'Statistics 201' }))
  await expect(note(yui)).toContainText(t('home.teamChange.gone'))
})

test('a yes from before a teammate left deletes nothing', async ({ signUp, t }) => {
  const { teacher, classPath, joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  const ken = await joinTeam(signUp, t, teamPath, 'Ken')
  const { page } = teacher
  await page.goto(classPath)
  const teams = page.getByRole('region', { name: t('organizer.heading') })
  await teams.locator('details summary').click()
  await teams.getByLabel(t('organizer.moveLabel', { name: 'Yui' }), { exact: true }).selectOption({ label: t('organizer.removeFromTeam') })
  await expect(teams.getByText(t('organizer.ask.body'))).toBeVisible()

  await ken.page.goto(classPath)
  await button(ken.page, t('pods.leavePod')).click()
  await button(ken.page, t('pods.leaveYes')).click()
  await expect(ken.page.getByText(t('pods.notInPodTitle'))).toBeVisible()

  await button(teams, t('organizer.ask.confirmRemove')).click()
  await expect(teams.getByText(t('errors.teamOfOne'))).toBeVisible()
  await expect(teams.getByText(t('organizer.ask.bodyAlone', { name: 'Yui', team: t('organizer.teamNo', { n: 1 }) }))).toBeVisible()
  await expect(button(teams, t('organizer.ask.confirmRemoveAlone'))).toBeVisible()
  expect(projectsBy(yui)).toBe('1')
})

test('someone else goes on with a text task, without its text', async ({ signUp, t }) => {
  const { classPath, joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  const ken = await joinTeam(signUp, t, teamPath, 'Ken')
  await addTask(ken, t, { title: 'Script', characters: { goal: 100 } })
  await taskRow(ken.page, 'Script').getByRole('link', { name: t('project.keepWriting') }).click()
  await ken.page.waitForURL(/\/write$/)
  await ken.page.getByRole('textbox', { name: t('editor.label') }).click()
  await ken.page.keyboard.type('secret words')
  await ken.page.keyboard.press('Control+s')
  await expect(ken.page.getByText(t('editor.status.saved', { time: '|' }).split('|')[0]).first()).toBeVisible()
  await ken.page.goto(classPath)
  await button(ken.page, t('pods.leavePod')).click()
  await button(ken.page, t('pods.leaveYes')).click()
  await expect(ken.page.getByText(t('pods.notInPodTitle'))).toBeVisible()

  const { page } = yui
  const row = taskRow(page, 'Script')
  const chars = (total: string) => row.getByText(t('project.valueChars', { total, target: '100' })).first()
  await page.goto(`${classPath}/project`)
  await button(row, t('project.claim')).click()
  await expect(chars('11')).toBeVisible()
  await expect(row.getByRole('link', { name: t('project.keepWriting') })).toHaveCount(0)
  await button(row, t('project.log.open')).click()
  await row.getByLabel(t('project.log.amountCharacters')).fill('20')
  await button(row, t('project.log.submit')).click()
  await expect(chars('31')).toBeVisible()
  expect(await page.content()).not.toContain('secret words')

  // It can't be deleted: Ken's text hangs on it. The page says so.
  await row.getByRole('link', { name: `${t('project.editTask')} Script` }).click()
  await page.waitForURL(/\/tasks\//)
  await expect(page.getByText(t('taskEdit.delete.holdsText'))).toBeVisible()
})

test('logging on a task that was passed on or deleted says what happened to it', async ({ signUp, t }) => {
  const { classPath, joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  const ken = await joinTeam(signUp, t, teamPath, 'Ken')
  for (const title of ['Slides', 'Handout']) await addTask(ken, t, { title, count: { unit: 'p', goal: 10 } })
  const board = `${classPath}/project`
  await ken.page.goto(board)
  await yui.page.goto(board)
  const change = (title: string, sql: string) =>
    asDatabaseOwner(
      yui,
      `${sql} where title = '${title}' and project_id in (select id from public.projects where created_by = (select id from auth.users where email = :'email'));`
    )
  change('Slides', `update public.project_tasks set owner_id = (select id from auth.users where email = :'email')`)
  change('Handout', 'delete from public.project_tasks')

  for (const [title, error] of [
    ['Slides', 'errors.notOwnTask'],
    ['Handout', 'errors.taskNotFound'],
  ]) {
    const row = taskRow(ken.page, title)
    await button(row, t('project.log.open')).click()
    await row.getByLabel(t('project.log.amountCount', { unit: 'p' })).fill('3')
    await button(row, t('project.log.submit')).click()
    await expect(ken.page.getByText(t(error)).first()).toBeVisible()
  }
})
