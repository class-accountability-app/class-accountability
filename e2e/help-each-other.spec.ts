import { addProject, addTask, asDatabaseOwner, button, expect, expectAccessible, expectNoSidewaysScroll, joinTeam, newClass, newTeam, taskRow, test } from './helpers'

test('「困っています」 is seen on Home and at the top of the board', async ({ signUp, t }) => {
  const { classPath, joinPath } = await newClass(signUp, t)
  const board = `${classPath}/project`
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  const ken = await joinTeam(signUp, t, teamPath, 'Ken')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  const mine = taskRow(yui.page, 'Slides')
  await mine.getByText(t('project.more'), { exact: true }).click()
  await mine.getByText(t('project.stuck.open'), { exact: true }).click()
  await mine.getByLabel(t('project.stuck.label')).fill('I can’t find the numbers')
  await button(mine, t('project.stuck.submit')).click()
  await expect(mine.getByText('I can’t find the numbers')).toBeVisible()

  const card = ken.page.getByRole('region', { name: t('project.stuck.heading') })
  const { page } = ken
  for (const path of [board, '/']) {
    await page.goto(path)
    await expect(card).toContainText(t('project.stuck.line', { name: 'Yui', title: 'Slides' }))
    await expect(card).toContainText('I can’t find the numbers')
    await expectAccessible(page, `${path} with a teammate who is stuck`)
    await expectNoSidewaysScroll(page)
  }
  // Another project comes up first now: the card says which one it is.
  addProject(yui, 'Survey')
  await page.goto(board)
  await expect(page.getByRole('heading', { name: 'Survey' }).first()).toBeVisible()
  await expect(card).toContainText(t('project.stuck.lineIn', { name: 'Yui', title: 'Slides', project: 'Final presentation' }))
  await card.getByRole('button').click()
  await expect(page.getByRole('dialog', { name: t('nudges.dialogTitle', { name: 'Yui' }) })).toBeVisible()

  // Not on my own board, and Ken is told once, without the note.
  await yui.page.goto(board)
  await expect(yui.page.getByRole('region', { name: t('project.stuck.heading') })).toHaveCount(0)
  expect(asDatabaseOwner(ken, `select count(*) from public.push_events where kind = 'task_stuck' and user_id = (select id from auth.users where email = :'email');`)).toBe('1')
})

test('a task given to a teammate can be taken back, and they are told', async ({ signUp, t }) => {
  const { classPath, joinPath } = await newClass(signUp, t)
  const board = `${classPath}/project`
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  const ken = await joinTeam(signUp, t, teamPath, 'Ken')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  const { page } = yui
  await page.goto(board)
  const handOver = async (to: string) => {
    const row = taskRow(page, 'Slides')
    await row.getByText(t('project.more'), { exact: true }).click()
    await row.getByText(t('project.handOver.open'), { exact: true }).click()
    // Nobody is chosen for you.
    await expect(row.getByLabel(t('project.handOver.to'))).toHaveValue('')
    await button(row, t('project.handOver.submit')).click()
    await expect(row.getByText(t('errors.handOverPick'))).toBeVisible()
    await row.getByLabel(t('project.handOver.to')).selectOption({ label: to })
    await button(row, t('project.handOver.submit')).click()
  }
  const note = page.getByRole('status').filter({ has: button(page, t('project.handOver.undo')) })
  const myTasks = page.getByRole('region', { name: t('project.myTasks') })

  await handOver('Ken')
  await expect(note).toContainText(t('project.handOver.done', { title: 'Slides', name: 'Ken' }))
  await expect(page.locator('#my-tasks-heading')).toBeFocused()
  await expect(button(page, t('project.handOver.undo'))).toBeInViewport()
  await expectAccessible(page, 'the board after a task was handed over')
  await expectNoSidewaysScroll(page)
  await button(page, t('project.handOver.undo')).click()
  await expect(page.getByText(t('project.handOver.undone', { title: 'Slides' }))).toBeVisible()
  await expect(button(myTasks, t('project.log.open'))).toBeVisible()

  // To nobody, and back.
  await handOver(t('project.handOver.nobody'))
  await expect(note).toContainText(t('project.handOver.doneNobody', { title: 'Slides' }))
  await button(page, t('project.handOver.undo')).click()
  await expect(button(myTasks, t('project.log.open'))).toBeVisible()

  // For good: Ken sees who it came from, on Home and on the board.
  await handOver('Ken')
  await expect(note).toBeVisible()
  await ken.page.goto('/')
  await expect(ken.page.getByText(t('project.handOver.givenBy', { name: 'Yui' }))).toBeVisible()
  await expectAccessible(ken.page, 'Home with a task someone gave me')
  await ken.page.goto(board)
  const news = ken.page.getByRole('region', { name: new RegExp(`${t('whatChanged.title')}|${t('whatChanged.titleFirst')}`) })
  await expect(news.getByText(t('whatChanged.taskGiven.by', { name: 'Yui', title: 'Slides' }))).toBeVisible()

  // Ken has finished it: nothing to take back any more.
  await ken.page.goto(board)
  const row = taskRow(ken.page, 'Slides')
  await button(row, t('project.log.open')).click()
  await row.getByLabel(t('project.log.amountCount', { unit: 'p' })).fill('10')
  await button(row, t('project.log.submit')).click()
  await expect(ken.page.getByText(t('project.done.title'))).toBeVisible()
  await button(page, t('project.handOver.undo')).click()
  await expect(page.getByText(t('errors.takeBackTooLate'))).toBeVisible()
})

test('a shared check-in puts the next one on the card', async ({ signUp, t }) => {
  const { classPath, joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  const { page } = yui
  for (const path of ['/', `${classPath}/project`]) {
    await page.goto(path)
    await expect(page.getByRole('link', { name: t('project.checkin.submit') })).toBeVisible()
  }
  await page.goto(`${classPath}/project/checkin`)
  await button(page, t('project.checkin.send')).click()
  await page.waitForURL(/\/checkins$/)
  const [from, due] = [4, 7].map((days) => new Date(Date.now() + (9 + days * 24) * 60 * 60 * 1000))
  const day = (d: Date) => new RegExp(`${d.getUTCMonth() + 1}月${d.getUTCDate()}日|${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}`)
  for (const path of ['/', `${classPath}/project`]) {
    await page.goto(path)
    const card = page.locator('section:visible').filter({ has: page.getByText(t('project.checkin.kicker'), { exact: true }) }).last()
    await expect(card.getByText(day(due)).first()).toBeVisible()
    await expect(card.getByText(day(from)).first()).toBeVisible()
  }
})

// Ten days into a project with a check-in every 4 days, the third round is two
// days old. A new rhythm used to cut the days into rounds anew: what had just
// been shared belonged to no round, and everyone was asked again (0078).
test('a new check-in rhythm keeps the round that is going on', async ({ signUp, t }) => {
  const { classPath, joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  const ken = await joinTeam(signUp, t, teamPath, 'Ken')
  const { page } = yui
  const board = `${classPath}/project`
  asDatabaseOwner(
    yui,
    `set session_replication_role = replica;
     update public.projects set start_date = start_date - 10, checkin_from = checkin_from - 10
     where created_by = (select id from auth.users where email = :'email');
     update public.pairing_members set joined_at = joined_at - interval '10 days'
     where pairing_id in (select pairing_id from public.projects where created_by = (select id from auth.users where email = :'email'));`
  )
  await page.goto(`${board}/checkin`)
  await page.getByLabel(t('project.checkin.noteLabel')).fill('The charts come next week.')
  await button(page, t('project.checkin.send')).click()
  await page.waitForURL(/\/checkins$/)
  const asked = page.getByRole('link', { name: t('project.checkin.submit') })

  await page.goto(`${board}/edit`)
  await page.getByLabel(t('project.checkinLabel')).fill('7')
  await button(page, t('projectEdit.save')).click()
  await page.waitForURL(/\/project$/)
  await expect(page.getByRole('heading', { name: t('project.myTasks') })).toBeVisible()
  await expect(asked, 'Yui has shared this round').toHaveCount(0)
  await ken.page.goto(`${board}/checkins`)
  await expect(ken.page.getByText('The charts come next week.')).toBeVisible()
  await ken.page.goto(board)
  await expect(ken.page.getByRole('link', { name: t('project.checkin.submit') }).first(), 'Ken has not').toBeVisible()
})
