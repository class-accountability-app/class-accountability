import { addTask, asDatabaseOwner, button, expect, expectAccessible, expectNoSidewaysScroll, joinPathOn, joinTeam, logIn, newClass, newTeam, taskRow, test } from './helpers'

test('a teacher follows a team, posts news and never edits the board', async ({ signUp, t }) => {
  const { teacher, classPath, joinPath } = await newClass(signUp, t)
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
  // The notification opens the project page: also for someone who has no team
  // yet, and for a team without a project (0078).
  const mio = await signUp('Mio', { path: joinPath, invited: 'class' })
  for (const starting of [false, true]) {
    if (starting) {
      await mio.page.goto(classPath)
      await button(mio.page, t('pods.createPod')).click()
      await mio.page.getByRole('link', { name: t('nextStep.startProject.action') }).click()
      await mio.page.waitForURL(/\/project$/)
      await expect(mio.page.getByLabel(t('project.titleLabel'))).toBeVisible()
    } else await mio.page.goto(`${classPath}/project`)
    await expect(mio.page.getByText('Bring your laptop on Friday')).toBeVisible()
    await expectAccessible(mio.page, `an announcement ${starting ? 'before the project has started' : 'without a team'}`)
  }

  // Deleting what every student reads asks first, a milestone like the news.
  const tools = page.getByRole('main')
  await button(tools, t('organizer.announceDelete')).click()
  await expect(tools.getByText(t('organizer.announceDeleteTitle'))).toBeVisible()
  await expectAccessible(page, 'the question before an announcement is deleted')
  await button(tools, t('common.cancel')).click()
  await expect(button(tools, t('organizer.announceDelete'))).toBeFocused()
  const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  const milestoneName = tools.getByLabel(t('planning.milestoneTitleLabel'), { exact: true })
  if (!(await milestoneName.isVisible())) await tools.getByText(t('planning.milestonesHeading'), { exact: true }).first().click()
  await milestoneName.fill('Outline ready')
  await tools.getByLabel(t('planning.milestoneDueLabel'), { exact: true }).fill(nextWeek)
  await tools.getByLabel(t('planning.milestonePercentLabel'), { exact: true }).fill('30')
  await button(tools, t('planning.milestoneAdd')).click()
  await button(tools, t('planning.milestoneDelete')).click()
  await expect(tools.getByText(t('planning.milestoneDeleteTitle', { title: 'Outline ready' }))).toBeVisible()
  await expectNoSidewaysScroll(page)
  await button(tools, t('planning.milestoneDeleteYes')).click()
  await expect(button(tools, t('planning.milestoneDelete'))).toHaveCount(0)
  await expect(tools.getByText('Outline ready', { exact: true })).toHaveCount(0)
  await yui.page.reload()
  await expect(yui.page.getByText('Bring your laptop on Friday').first()).toBeVisible()
  await button(tools, t('organizer.announceDelete')).click()
  await button(tools, t('organizer.announceDeleteYes')).click()
  await expect(tools.getByText('Bring your laptop on Friday')).toHaveCount(0)
  await yui.page.reload()
  await expect(yui.page.getByText('Slides').first()).toBeVisible()
  await expect(yui.page.getByText('Bring your laptop on Friday')).toHaveCount(0)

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
  await button(card, t('organizer.ask.confirmRemove')).click()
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

test('two students with the same name can be told apart', async ({ signUp, t }) => {
  const { teacher, joinPath } = await newClass(signUp, t)
  await newTeam(signUp, t, joinPath, 'Sakura')
  await signUp('Sakura', { path: joinPath, invited: 'class' })
  await signUp('Ken', { path: joinPath, invited: 'class' })
  const { page } = teacher
  await page.reload()
  await page.getByText(t('classSettings.remove.open')).click()
  const names = await page.getByLabel(t('classSettings.remove.label')).locator('option').allTextContents()
  // Team 1 or no team, and when they joined.
  const [team, none] = [t('organizer.teamNo', { n: 1 }), t('organizer.sameNameNoTeam')]
  expect(names.filter((name) => name.startsWith('Sakura') && name.includes(team) && /\d:\d\d/.test(name))).toHaveLength(1)
  expect(names.filter((name) => name.startsWith('Sakura') && name.includes(none))).toHaveLength(1)
  expect(names).toContain('Ken')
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
  await late.page.goto(joinPath)

  const { page } = teacher
  await page.reload()
  await button(page, t('classSettings.close.open')).click()
  await button(page, t('classSettings.close.confirm')).click()
  await expect(button(page, t('classSettings.reopen.button'))).toBeVisible()

  await button(late.page, t('join.submit')).click()
  await expect(late.page.getByText(t('errors.classClosed'))).toBeVisible()
  await late.page.reload()
  await expect(late.page.getByText(t('errors.classNeedsPlan'))).toBeVisible()
  await expect(button(late.page, t('join.submit'))).toHaveCount(0)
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

test('a class without a plan says so before anyone presses join', async ({ newBrowser, signUp, t }) => {
  const { teacher, classPath, joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  const mei = await signUp('Mei')
  // The semester of its plan is over.
  asDatabaseOwner(
    teacher,
    `update public.class_plans set term_start = '2025-04-01'
     where class_id in (select id from public.classes where created_by = (select id from auth.users where email = :'email'));`
  )

  // The teacher: next to the link and the QR code, with the way to the plan.
  await teacher.page.reload()
  const invite = teacher.page.locator('#invite')
  await expect(invite.getByText(t('invite.noNewStudents.teacher'))).toBeVisible()
  await expect(invite.getByRole('link', { name: t('invite.noNewStudents.toPlan') })).toHaveAttribute('href', '#class-plan')
  await expect(teacher.page.locator('#class-plan')).toBeVisible()
  await expectAccessible(teacher.page, 'a class page without a plan')
  // A student who would pass the link on.
  await yui.page.goto(classPath)
  await yui.page.getByText(t('pods.showLinkQr'), { exact: true }).click()
  await expect(yui.page.locator('#invite').getByText(t('invite.noNewStudents.student'))).toBeVisible()

  // Someone with the link or a team's code: no button that would be refused.
  const notNow = t('errors.classNeedsPlan')
  for (const [path, submit] of [[joinPath, 'join.submit'], [teamPath, 'teamJoin.submit']]) {
    await mei.page.goto(path)
    await expect(mei.page.getByText(notNow)).toBeVisible()
    await expect(button(mei.page, t(submit))).toHaveCount(0)
    await expectAccessible(mei.page, `${path.split('/')[1]}: a class that takes no new students`)
  }
  // A new account on the way there gives a name first, and isn't told it joined.
  const page = await newBrowser()
  await page.goto(`/login?next=${encodeURIComponent(joinPath)}`)
  await logIn(page, t, `${crypto.randomUUID()}@example.com`)
  await page.getByLabel(t('welcome.label'), { exact: true }).fill('Sora')
  await expect(button(page, t('welcome.join'))).toHaveCount(0)
  await button(page, t('welcome.submit')).click()
  await expect(page.getByText(notNow)).toBeVisible()
  // Someone in the class already still joins a team.
  await yui.page.goto(joinPath)
  await expect(yui.page).toHaveURL(new RegExp(`${classPath}`))
})

test('a big new class is split into teams without scrolling past every name', async ({ signUp, t }) => {
  const { teacher } = await newClass(signUp, t)
  const { page } = teacher
  asDatabaseOwner(
    teacher,
    `with new as (
       insert into auth.users (id, email, aud, role)
       select gen_random_uuid(), 'many-' || g || '-' || gen_random_uuid() || '@example.com', 'authenticated', 'authenticated' from generate_series(1, 24) g
       returning id
     )
     insert into public.class_memberships (class_id, user_id, role, status)
     select c.id, new.id, 'student', 'active' from new, public.classes c
     where c.created_by = (select id from auth.users where email = :'email');`
  )
  await page.reload()
  const split = button(page, t('organizer.autoSplit', { count: 24 }))
  const names = page.getByText(t('organizer.byHand', { count: 24 }), { exact: true })
  await expect(split).toBeVisible()
  await expect(page.getByRole('checkbox').first()).toBeHidden()
  const [button24, fold] = [await split.boundingBox(), await names.boundingBox()]
  expect(button24!.y, 'the split comes first').toBeLessThan(fold!.y)
  await names.click()
  await expect(page.getByRole('checkbox').filter({ visible: true })).toHaveCount(24)
  await expectAccessible(page, 'a big class whose names are open')
  // Two by hand, the rest at once.
  for (const n of [0, 1]) await page.getByRole('checkbox').nth(n).check()
  await button(page, t('organizer.makeTeam', { count: 2 })).click()
  await button(page, t('organizer.autoSplit', { count: 22 })).click()
  await expect(page.getByText(t('organizer.unassignedNone'))).toBeVisible()
})
