import { addTask, asDatabaseOwner, button, expect, expectAccessible, finishedDaysAgo, joinTeam, newClass, newTeam, taskRow, test, type Person } from './helpers'

test('the finished work of someone who left stays nobody’s', async ({ signUp, t }) => {
  const { teacher, classPath, joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  const ken = await joinTeam(signUp, t, teamPath, 'Ken')
  for (const title of ['Interviews', 'Charts']) await addTask(ken, t, { title, count: { unit: 'p', goal: 5 } })
  finishedDaysAgo(ken, 'Interviews', 3)
  await ken.page.goto(classPath)
  await button(ken.page, t('pods.leavePod')).click()
  await expect(button(ken.page, t('common.cancel'))).toBeFocused()
  await button(ken.page, t('pods.leaveYes')).click()
  await expect(ken.page.getByText(t('pods.notInPodTitle'))).toBeVisible()

  // Only the unfinished one is there to take.
  const { page } = yui
  await page.goto('/')
  await expect(page.getByText(t('home.noMyTasksClaim', { count: 1 }))).toBeVisible()
  const board = `${classPath}/project`
  await page.goto(board)
  await expect(page.getByRole('heading', { name: t('project.unassigned') })).toBeVisible()
  await page.getByText(t('project.finishedTasks', { count: 1 })).click()
  await expect(taskRow(page, 'Interviews')).toBeVisible()
  await expect(button(taskRow(page, 'Interviews'), t('project.claim'))).toHaveCount(0)
  await expect(button(taskRow(page, 'Charts'), t('project.claim'))).toBeVisible()

  // A team of one shares nothing out, so someone joins first.
  await joinTeam(signUp, t, teamPath, 'Mei')
  await page.goto(board)
  await button(page, t('project.shareOut.open')).click()
  await expect(page.getByText(t('project.shareOut.confirm', { count: 1 }))).toBeVisible()
  await button(page, t('project.shareOut.submit')).click()
  await expect(page.getByRole('heading', { name: t('project.unassignedDone') })).toBeVisible()
  await expect(page.getByRole('heading', { name: t('project.unassigned') })).toHaveCount(0)
  await expect(button(page, t('project.shareOut.open'))).toHaveCount(0)

  // The teacher doesn't read it as somebody else's.
  await teacher.page.goto(classPath)
  await teacher.page.locator('a[href*="/teams/"]').first().click()
  await expect(taskRow(teacher.page, 'Interviews')).toContainText(t('teacherBoard.noOwner'))
  await expect(taskRow(teacher.page, 'Charts')).not.toContainText(t('teacherBoard.noOwner'))
})

// Due days in the past can't be chosen in the app, so the database's owner sets them.
function setDue(person: Person, title: string, days: number): void {
  const changed = asDatabaseOwner(
    person,
    `set session_replication_role = replica;
     update public.project_tasks set due = (now() at time zone 'Asia/Tokyo')::date + (${days})
     where title = '${title}' and owner_id = (select id from auth.users where email = :'email') returning 1;`
  )
  expect(changed, 'one task was changed').toBe('1')
}

test('the nearest due day comes first, and the teacher reads what is late', async ({ signUp, t }) => {
  const { teacher, classPath, joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  const titles = ['Someday', 'Later', 'Outline', 'Soon', 'Late']
  for (const title of titles) await addTask(yui, t, { title, count: { unit: 'p', goal: 5 } })
  for (const [title, days] of [['Later', 9], ['Outline', -5], ['Soon', 2], ['Late', -1]] as const) setDue(yui, title, days)
  finishedDaysAgo(yui, 'Outline', 6)

  const { page } = yui
  const order = (name: string) =>
    page.getByRole('region', { name }).getByText(new RegExp(`^(${titles.join('|')})$`)).filter({ visible: true }).allInnerTexts()
  const board = `${classPath}/project`
  await page.goto(board)
  await expect(taskRow(page, 'Late')).toBeVisible()
  expect(await order(t('project.myTasks')), 'the board; the finished one is folded').toEqual(['Late', 'Soon', 'Later', 'Someday'])
  for (const [path, name] of [['/', t('home.myTasks')], [`${board}/checkin`, t('project.checkin.preview')]]) {
    await page.goto(path)
    await expect(taskRow(page, 'Late')).toBeVisible()
    expect(await order(name), `${path}: finished last`).toEqual(['Late', 'Soon', 'Later', 'Someday', 'Outline'])
  }

  await teacher.page.goto(classPath)
  await teacher.page.locator('a[href*="/teams/"]').first().click()
  const late = t('project.overdueTask', { date: '|' }).split('|')[1]
  await expect(taskRow(teacher.page, 'Late')).toContainText(late)
  for (const title of ['Soon', 'Later', 'Outline', 'Someday']) await expect(taskRow(teacher.page, title)).not.toContainText(late)
})

// One digit too many in the year, which some browsers let through: the board
// broke for the whole team on such a day (0078).
test('a mistyped year is refused, and the field says so', async ({ signUp, t }) => {
  const { classPath, joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  const { page } = yui
  const board = `${classPath}/project`
  const mistype = async (label: string) => {
    const field = page.getByLabel(label, { exact: true })
    await field.evaluate((el) => el.removeAttribute('max'))
    await field.fill('20270-03-01')
  }
  await page.goto(`${board}/edit`)
  await mistype(t('project.deadlineLabel'))
  await button(page, t('projectEdit.save')).click()
  await expect(page.getByText(t('errors.deadlineInvalid'))).toBeVisible()
  await expectAccessible(page, 'a deadline with a mistyped year')

  await page.goto(`${board}/tasks/new`)
  await page.getByLabel(t('project.newTask.name')).fill('Slides')
  await page.locator('input[name="metric"][value="status"]').check()
  await mistype(t('project.newTask.due'))
  await button(page, t('project.newTask.submit')).click()
  await expect(page.getByText(t('errors.dueInvalid'))).toBeVisible()
  await page.goto(board)
  await expect(page.getByText('20270')).toHaveCount(0)
  await expect(page.getByText(t('project.noDeadline'))).toBeVisible()
})
