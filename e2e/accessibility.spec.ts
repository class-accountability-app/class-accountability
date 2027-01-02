import type { Page } from '@playwright/test'
import { addTask, button, expect, expectAccessible, expectNoSidewaysScroll, joinTeam, newClass, newTeam, taskRow, test } from './helpers'

// axe on the logged-in screens, with something on them: an empty page passes
// too easily. The public pages are in scripts/axe-public.mjs.

// Folded parts aren't checked while they are closed.
const unfold = (page: Page) =>
  page.evaluate(() => document.querySelectorAll('main details').forEach((part) => part.setAttribute('open', '')))

test('a student’s own screens are accessible', async ({ signUp, t }) => {
  const { classPath, joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  const { page } = yui
  const board = `${classPath}/project`
  await expectAccessible(page, 'the board without tasks')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  await addTask(yui, t, { title: 'Script', characters: { goal: 100 } })
  await joinTeam(signUp, t, teamPath, 'Ken')

  await page.goto(board)
  await unfold(page)
  await expectAccessible(page, 'the board')
  const row = taskRow(page, 'Slides')
  await button(row, t('project.log.open')).click()
  await button(row, t('project.log.submit')).click()
  await expect(row.getByText(t('errors.logAmountInvalid'))).toBeVisible()
  await expectAccessible(page, 'the board with a mistake in ＋記録')
  await row.getByLabel(t('project.log.amountCount', { unit: 'p' })).fill('10')
  await button(row, t('project.log.submit')).click()
  await expect(page.getByText(t('project.done.title'))).toBeVisible()
  await expectAccessible(page, 'the board with a finished task')

  await page.goto(`${board}/tasks/new`)
  await button(page, t('project.newTask.submit')).click()
  await expect(page.getByText(t('errors.titleRequired'))).toBeVisible()
  await expectAccessible(page, 'add a task')

  await page.goto(board)
  await taskRow(page, 'Slides').getByRole('link', { name: `${t('project.editTask')} Slides` }).click()
  await expect(page.getByRole('heading', { level: 1, name: t('taskEdit.pageTitle') })).toBeVisible()
  await unfold(page)
  await expectAccessible(page, 'edit a task')

  await page.goto(`${board}/checkin`)
  await expectAccessible(page, 'the check-in')
  await page.getByLabel(t('project.checkin.noteLabel')).fill('Slides are ready')
  await button(page, t('project.checkin.send')).click()
  await page.waitForURL(/\/checkins$/)
  await page.reload()
  await expect(page.getByText('Slides are ready')).toBeVisible()
  await expectAccessible(page, 'the team’s check-ins')
  await page.goto(`${board}/checkin`)
  await expect(page.getByLabel(t('project.checkin.noteLabel'))).toHaveCount(0)
  await expectAccessible(page, 'the check-in after sharing')

  for (const path of ['/', '/classes', classPath, '/settings', '/settings/delete-account']) {
    await page.goto(path)
    await unfold(page)
    await expectAccessible(page, path === classPath ? 'the class page' : path)
  }
})

test('finishing a project is accessible', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  const { page } = yui
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  await button(page, t('project.finish.button')).click()
  await expect(button(page, t('project.finish.confirm'))).toBeVisible()
  await expectAccessible(page, 'the board before finishing the project')
  await button(page, t('project.finish.confirm')).click()
  await expect(page.getByRole('heading', { name: t('project.history.heading') })).toBeVisible()
  await expectAccessible(page, 'the board between projects')
  await page.getByRole('main').getByRole('link', { name: /Final presentation/ }).click()
  await page.waitForURL(/\/history\//)
  await page.reload()
  await expectAccessible(page, 'a finished project')
})

test('meetings and 声かけ are accessible', async ({ signUp, t, isMobile }) => {
  const { classPath, joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  const ken = await joinTeam(signUp, t, teamPath, 'Ken')
  const { page } = ken
  const meetings = `${classPath}/project/meetings`

  await page.goto(`${meetings}/new`)
  await page.getByLabel(t('project.poll.titleLabel')).fill('Midway check')
  // Next week: none of its times has passed yet.
  await button(page, t('project.poll.nextWeek')).click()
  const times = page.getByRole('table').getByRole('button')
  await times.nth(0).click()
  await times.nth(1).click()
  await unfold(page)
  await expectAccessible(page, 'a new meeting poll')
  await expectNoSidewaysScroll(page)
  await button(page, t('project.poll.submit')).click()
  await page.waitForURL(/\/meetings\/[0-9a-f-]{36}$/)
  const poll = new URL(page.url()).pathname

  await page.goto(poll)
  await button(page, t('project.vote.answers.yes')).first().click()
  await button(page, t('project.vote.answers.maybe')).last().click()
  await expect(page.getByRole('list').filter({ has: button(page, t('project.vote.answers.yes')) })).toHaveAttribute('aria-busy', 'false')
  await page.reload()
  await expectAccessible(page, 'an open meeting poll')
  await expectNoSidewaysScroll(page)
  await page.goto(meetings)
  await expectAccessible(page, 'the meetings')
  await page.goto(poll)
  await button(page, t('project.vote.confirm')).click()
  await button(page, t('project.vote.confirmYes')).click()
  await expect(page.getByRole('heading', { name: t('project.meeting.agenda') })).toBeVisible()
  await expectAccessible(page, 'a fixed meeting')
  await expectNoSidewaysScroll(page)

  await page.goto(`${classPath}/project`)
  const status = page.getByRole('region', { name: t('teamStatus.heading') })
  if (isMobile) await status.locator('summary').click()
  await status.getByRole('button', { name: /Yui/ }).click()
  const popup = page.getByRole('dialog', { name: t('nudges.dialogTitle', { name: 'Yui' }) })
  await button(popup, t('nudges.quickHow')).click()
  await expectAccessible(page, 'the 声かけ pop-up')
  await button(popup, t('nudges.submit')).click()
  await expect(popup.getByRole('status')).toHaveText(t('nudges.sent'))
  await expectAccessible(page, 'the 声かけ pop-up after sending')

  await yui.page.goto('/nudges')
  await expect(yui.page.getByText(t('nudges.quickHow')).first()).toBeVisible()
  await expectAccessible(yui.page, '/nudges')
})

test('the writing editor is accessible', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  const { page } = yui
  await addTask(yui, t, { title: 'Script', characters: { goal: 100 } })
  await taskRow(page, 'Script').getByRole('link', { name: t('project.keepWriting') }).click()
  await page.waitForURL(/\/write$/)
  const text = page.getByRole('textbox', { name: t('editor.label') })
  await expect(text).toBeVisible()
  await expectAccessible(page, 'the empty editor')
  await text.click()
  await page.keyboard.type('secret words')
  await page.keyboard.press('Control+s')
  await expect(page.getByText(t('editor.status.saved', { time: '|' }).split('|')[0]).first()).toBeVisible()
  await unfold(page)
  await expectAccessible(page, 'the editor')

  // 履歴: the list, then one version, which can be scrolled with the keyboard.
  await button(page, t('editor.history.open')).click()
  const history = page.getByRole('dialog')
  const show = history.getByRole('button', { name: t('editor.history.preview') })
  await expect(show.first()).toBeVisible()
  await expectAccessible(page, 'the versions')
  await show.first().click()
  await expect(button(history, t('editor.history.restore'))).toBeVisible()
  await expectAccessible(page, 'one version')
})

test('a teacher’s screens are accessible', async ({ signUp, t }) => {
  const { teacher, classPath, joinPath } = await newClass(signUp, t)
  const { page } = teacher
  await expectAccessible(page, 'the teacher’s class page without students')
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })

  await page.goto(classPath)
  await page.getByLabel(t('organizer.announceLabel')).fill('Bring your laptop on Friday')
  await button(page, t('organizer.announceSend')).click()
  await expect(button(page, t('organizer.announceDelete'))).toBeVisible()
  await unfold(page)
  await expectAccessible(page, 'the teacher’s class page')

  await page.getByRole('link', { name: t('teacher.openBoard') }).click()
  await page.waitForURL(/\/teams\//)
  await expect(page.getByText(t('teacherBoard.readOnly'))).toBeVisible()
  await unfold(page)
  await expectAccessible(page, 'the teacher’s view of a board')
  await page.goto(`${new URL(page.url()).pathname}/report`)
  await expectAccessible(page, 'the report')

  for (const path of ['/', '/classes', '/nudges', '/settings']) {
    await page.goto(path)
    await unfold(page)
    await expectAccessible(page, `the teacher’s ${path}`)
  }
})

test('the demo of the teacher’s screens is accessible', async ({ newBrowser }) => {
  const page = await newBrowser()
  for (const path of ['/teachers/demo', '/teachers/demo/board', '/teachers/demo/report', '/teachers/demo/board?project=nothing']) {
    await page.goto(path)
    await unfold(page)
    await expectAccessible(page, path)
    await expectNoSidewaysScroll(page)
  }
})
