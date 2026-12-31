import { addTask, expect, expectNoSidewaysScroll, joinTeam, newClass, newTeam, taskRow, test } from './helpers'

test('writing is saved and counted, and only the writer can read it', async ({ signUp, t }) => {
  const { teacher, classPath, joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Script', characters: { goal: 100 } })

  await taskRow(yui.page, 'Script').getByRole('link', { name: t('project.keepWriting') }).click()
  await yui.page.waitForURL(/\/write$/)
  const writePath = new URL(yui.page.url()).pathname
  const text = yui.page.getByRole('textbox', { name: t('editor.label') })
  await text.click()
  // 11 characters: spaces aren't counted.
  await yui.page.keyboard.type('secret words')
  await yui.page.keyboard.press('Control+s')
  // The time is in the message, so only its first word.
  await expect(yui.page.getByText(t('editor.status.saved', { time: '|' }).split('|')[0]).first()).toBeVisible()
  await expectNoSidewaysScroll(yui.page)
  await yui.page.reload()
  await expect(text).toHaveText('secret words')

  const count = t('project.valueChars', { total: '11', target: '100' })
  await yui.page.goto(`${classPath}/project`)
  await expect(taskRow(yui.page, 'Script').getByText(count).first()).toBeVisible()
  // Writing has started the task (0073).
  await expect(taskRow(yui.page, 'Script').getByRole('combobox')).toHaveValue('doing')

  // A teammate sees the count. The writing page sends them back to the board.
  const ken = await joinTeam(signUp, t, teamPath, 'Ken')
  await expect(taskRow(ken.page, 'Script').getByText(count).first()).toBeVisible()
  await ken.page.goto(writePath)
  await expect(ken.page).toHaveURL(/\/project$/)
  expect(await ken.page.content()).not.toContain('secret words')

  // So does the teacher, on a board that says what is never shown.
  await teacher.page.reload()
  await teacher.page.getByRole('link', { name: t('teacher.openBoard') }).click()
  await expect(teacher.page.getByText(t('teacherBoard.notShown'))).toBeVisible()
  await expect(teacher.page.getByText(t('teacherBoard.writtenInApp')).first()).toBeVisible()
  await expect(teacher.page.getByText(t('project.status.doing'), { exact: true })).toBeVisible()
  expect(await teacher.page.content()).not.toContain('secret words')
})

test('a script that reaches its goal in a later save is done on the board', async ({ signUp, t }) => {
  const { classPath, joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Script', characters: { goal: 20 } })

  await taskRow(yui.page, 'Script').getByRole('link', { name: t('project.keepWriting') }).click()
  await yui.page.waitForURL(/\/write$/)
  const saved = yui.page.getByText(t('editor.status.saved', { time: '|' }).split('|')[0]).first()
  await yui.page.getByRole('textbox', { name: t('editor.label') }).click()

  // The first save is under the goal; the second one, in the same sitting, passes it.
  await yui.page.keyboard.type('0123456789')
  await yui.page.keyboard.press('Control+s')
  await expect(saved).toBeVisible()
  await yui.page.keyboard.type('0123456789')
  await yui.page.keyboard.press('Control+s')
  await expect(yui.page.getByText(t('project.done.title'))).toBeVisible()

  await yui.page.goto(`${classPath}/project`)
  await expect(taskRow(yui.page, 'Script').getByRole('combobox')).toHaveValue('done')
})
