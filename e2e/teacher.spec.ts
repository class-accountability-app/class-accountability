import { addTask, button, expect, expectAccessible, expectNoSidewaysScroll, joinPathOn, joinTeam, logIn, newClass, newTeam, taskRow, test } from './helpers'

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

test('a team’s card is folded with its names, and opens to rename it and take a student out', async ({ signUp, t }) => {
  const { teacher, joinPath } = await newClass(signUp, t)
  const { teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  await joinTeam(signUp, t, teamPath, 'Ken')
  const { page } = teacher
  await page.reload()
  const card = page.getByRole('region', { name: t('organizer.heading') }).locator('details')
  const name = card.getByLabel(t('organizer.teamName'), { exact: true })
  await expect(card).toHaveCount(1)
  await expect(card).toContainText('Yui')
  await expect(name).toBeHidden()
  await card.locator('summary').click()
  await name.fill('Peas')
  await button(card, t('organizer.save')).click()
  await expect(card.getByRole('heading', { name: 'Peas' })).toBeVisible()
  // It stays open after a save.
  await card.getByLabel(t('organizer.moveLabel', { name: 'Ken' })).selectOption({ label: t('organizer.removeFromTeam') })
  await expect(card.getByLabel(t('organizer.moveLabel', { name: 'Ken' }))).toHaveCount(0)
  await expect(name).toBeVisible()
  await expectNoSidewaysScroll(page)
})

test('a teacher’s Home asks for students first, then leads to the teams’ progress', async ({ signUp, t }) => {
  const { teacher, classPath, joinPath } = await newClass(signUp, t)
  const { page } = teacher
  await page.goto('/')
  await expect(page.getByRole('main').getByRole('link', { name: t('nextStep.share.action') })).toBeVisible()
  await newTeam(signUp, t, joinPath, 'Yui')
  await page.reload()
  await page.getByRole('main').getByRole('link', { name: t('nextStep.teams.action') }).click()
  await expect(page).toHaveURL(new RegExp(`${classPath}#team-progress$`))
  await expect(page.getByRole('region', { name: t('teacher.title') })).toBeInViewport()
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

test('a student stays a student and a teacher a teacher', async ({ signUp, t }) => {
  // A new teacher has the teacher's menu before the first class.
  const tanaka = await signUp('Tanaka', { teacher: true })
  await expect(tanaka.page, 'straight to the form that creates a class').toHaveURL(/\/classes#create-class$/)
  await expect(tanaka.page.getByLabel(t('classForm.nameLabel'))).toBeVisible()
  await expect(tanaka.page.getByRole('button', { name: t('joinClass.buttonCode') })).toHaveCount(0)
  await tanaka.page.goto('/nudges')
  await expect(tanaka.page.getByText(t('teacherAnnouncements.emptyTitle'))).toBeVisible()
  await expectAccessible(tanaka.page, 'a new teacher’s announcements')
  await tanaka.page.goto('/settings')
  await expect(tanaka.page.getByText(t('settings.accountType.teacher'))).toBeVisible()
  // In no team: none of what belongs to being in one.
  await expect(tanaka.page.getByText(t('settings.push.hint.teacher'))).toBeVisible()
  for (const key of ['settings.online.label', 'settings.away.label', 'google.settingsHeading', 'settings.calendar.heading'])
    await expect(tanaka.page.getByText(t(key), { exact: true })).toHaveCount(0)
  await expectAccessible(tanaka.page, 'a teacher’s settings')
  // Before the first class, the card is the one way to create it.
  await tanaka.page.goto('/')
  await expect(tanaka.page.getByRole('main').getByRole('link', { name: t('nextStep.createClass.action') })).toBeVisible()
  await expect(tanaka.page.getByRole('link', { name: t('joinClass.createNew') })).toHaveCount(0)

  // A student is offered no way to become one, and the address gives none.
  const { teacher, classPath, joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  const { page } = yui
  await page.goto('/settings')
  await expect(page.getByText(t('settings.accountType.student'))).toBeVisible()
  for (const key of ['settings.push.hint.student', 'settings.online.label', 'settings.away.label'])
    await expect(page.getByText(t(key), { exact: true })).toBeVisible()
  await expect(page.getByRole('main').getByText(/先生として登録|register as a teacher/i)).toHaveCount(0)
  await page.goto('/classes')
  await expect(page.getByRole('button', { name: t('joinClass.buttonCode') })).toBeVisible()
  await expect(page.getByRole('main').getByText(/先生として登録|register as a teacher/i)).toHaveCount(0)
  for (const path of ['/start/teacher', '/welcome?role=teacher']) {
    await page.goto(path)
    await expect(page).toHaveURL(/\/$/)
  }

  // A teacher who opens a student's link reads whom it is for.
  for (const path of [joinPath, teamPath]) {
    await tanaka.page.goto(path)
    await expect(tanaka.page.getByRole('heading', { name: t('join.teacherTitle') })).toBeVisible()
    await expect(button(tanaka.page, t('join.submit'))).toHaveCount(0)
  }
  await expectAccessible(tanaka.page, 'a student’s link opened by a teacher')

  // A team that has done nothing yet is not started, not on track.
  await teacher.page.goto(classPath)
  await expect(teacher.page.getByText(t('teacher.pace.notStarted'), { exact: true })).toBeVisible()
  await expect(teacher.page.getByText(t('teacher.pace.onTrack'), { exact: true })).toHaveCount(0)
  await teacher.page.goto('/')
  await expect(teacher.page.getByRole('heading', { name: t('home.teachingHeading') })).toBeVisible()
})

test('a teacher who came by a student’s link can still sign up as a teacher', async ({ newBrowser, signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const page = await newBrowser()
  await page.goto(joinPath)
  await logIn(page, t, `${crypto.randomUUID()}@example.com`)
  await expect(page.getByText(t('welcome.role.final.student'))).toBeVisible()
  await expectAccessible(page, 'the name step of a student')
  await page.getByRole('link', { name: t('welcome.role.changeFromStudent') }).click()
  await expect(page.getByText(t('welcome.role.final.teacher'))).toBeVisible()
  await expectNoSidewaysScroll(page)
  await expectAccessible(page, 'the name step of a teacher')
  await page.getByLabel(t('welcome.label'), { exact: true }).fill('Suzuki')
  await button(page, t('welcome.teacher.submit')).click()
  await expect(page).toHaveURL(/\/classes#create-class$/)
  await expect(page.getByLabel(t('classForm.nameLabel'))).toBeVisible()
})
