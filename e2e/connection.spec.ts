import { addTask, button, expect, expectAccessible, makePageOld, newClass, newTeam, taskRow, test } from './helpers'

// What was typed stays on the screen when it can't be sent (lib/try-send.ts):
// without it the whole page becomes the error page.

test('without a connection a form keeps what was typed and says it was not sent', async ({ signUp, t }) => {
  const { teacher, classPath, joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  const { page } = yui
  const connection = page.context()
  const board = `${classPath}/project`
  const notSent = page.getByText(t('errors.sendFailed'))

  await page.goto(`${board}/checkin`)
  const note = page.getByLabel(t('project.checkin.noteLabel'))
  await note.fill('The charts come next week.')
  await connection.setOffline(true)
  await button(page, t('project.checkin.send')).click()
  await expect(notSent).toBeVisible()
  await expect(note).toHaveValue('The charts come next week.')
  await expectAccessible(page, 'a check-in that could not be sent')
  await connection.setOffline(false)
  await button(page, t('project.checkin.send')).click()
  await expect(page.getByText('The charts come next week.')).toBeVisible()
  await expect(notSent).toHaveCount(0)

  // A status that couldn't be saved goes back to what it was.
  await page.goto(board)
  const status = taskRow(page, 'Slides').getByRole('combobox')
  await connection.setOffline(true)
  await status.selectOption('doing')
  await expect(notSent).toBeVisible()
  await expect(status).toHaveValue('todo')
  await connection.setOffline(false)
  const saved = page.waitForResponse((r) => r.request().method() === 'POST')
  await status.selectOption('doing')
  await expect(notSent).toHaveCount(0)
  await saved
  await page.goto(board)
  await expect(status).toHaveValue('doing')

  // The language switch sits outside the page, and used to take all of it.
  await connection.setOffline(true)
  await page.getByRole('banner').getByRole('button', { name: /English|日本語/ }).click()
  await expect(notSent).toBeVisible()
  await expectAccessible(page, 'the language switch without a connection')
  await page.getByRole('heading', { name: t('project.myTasks') }).click()
  await expect(notSent).toHaveCount(0)
  await connection.setOffline(false)

  // A teacher's announcement, and the button of a class link.
  const news = teacher.page.getByLabel(t('organizer.announceLabel'))
  await news.fill('Bring your laptop on Friday')
  await teacher.page.context().setOffline(true)
  await button(teacher.page, t('organizer.announceSend')).click()
  await expect(teacher.page.getByText(t('errors.sendFailed'))).toBeVisible()
  await expect(news).toHaveValue('Bring your laptop on Friday')
  await teacher.page.context().setOffline(false)
  await button(teacher.page, t('organizer.announceSend')).click()
  await expect(button(teacher.page, t('organizer.announceDelete'))).toBeVisible()
  await expect(news).toHaveValue('')

  const ken = await signUp('Ken')
  await ken.page.goto(joinPath)
  await ken.page.context().setOffline(true)
  await button(ken.page, t('join.submit')).click()
  await expect(ken.page.getByText(t('errors.sendFailed'))).toBeVisible()
  await ken.page.context().setOffline(false)
  await button(ken.page, t('join.submit')).click()
  await ken.page.waitForURL((url) => !url.pathname.startsWith('/join'))
})

test('a page from before the last release says so, and nothing is lost', async ({ signUp, t }) => {
  const { classPath, joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  await addTask(yui, t, { title: 'Script', characters: { goal: 100 } })
  const { page } = yui
  const board = `${classPath}/project`
  const reload = button(page, t('common.reloadPage'))

  // A form: the text is still there to copy, and the page can be read again.
  await page.goto(`${board}/checkin`)
  await makePageOld(page)
  // By its role: right after a reload the server's copy of the form is there
  // too, hidden, until React has taken over.
  const note = page.getByRole('textbox', { name: t('project.checkin.noteLabel') })
  await note.fill('The charts come next week.')
  await button(page, t('project.checkin.send')).click()
  await expect(page.getByText(t('errors.newVersion'))).toBeVisible()
  await expect(note).toHaveValue('The charts come next week.')
  await expectAccessible(page, 'a form from before the last release')
  await reload.click()
  await expect(page.getByText(t('errors.newVersion'))).toHaveCount(0)
  await note.fill('The charts come next week.')
  await button(page, t('project.checkin.send')).click()
  await expect(page.getByText('The charts come next week.')).toBeVisible()

  // ＋記録 keeps the entry on the device and sends it from the new page.
  await page.goto(board)
  await makePageOld(page)
  const mine = taskRow(page, 'Slides')
  await button(mine, t('project.log.open')).click()
  await mine.getByLabel(t('project.log.amountCount', { unit: 'p' })).fill('4')
  await button(mine, t('project.log.submit')).click()
  await expect(mine.getByText(t('project.log.queuedNewVersion'))).toBeVisible()
  await reload.click()
  await expect(mine.getByText(t('project.valueCount', { total: '4', target: '10', unit: 'p' })).first()).toBeVisible()

  // The editor keeps the text on the device, doesn't ask before it reloads,
  // and offers the text back.
  await taskRow(page, 'Script').getByRole('link', { name: t('project.keepWriting') }).click()
  await page.waitForURL(/\/write$/)
  await page.reload()
  await makePageOld(page)
  page.on('dialog', (dialog) => {
    throw new Error(`asked: ${dialog.type()}`)
  })
  const text = page.getByRole('textbox', { name: t('editor.label') })
  await text.click()
  await page.keyboard.type('secret words')
  await page.keyboard.press('Control+s')
  await expect(page.getByText(t('errors.documentNewVersion'))).toBeVisible()
  await reload.click()
  await button(page, t('editor.draft.restore')).click()
  await expect(text).toHaveText('secret words')
  await expect(page.getByText(t('editor.status.saved', { time: '|' }).split('|')[0]).first()).toBeVisible()
})

test('coming back to the app without a signal leaves the page as it is', async ({ signUp, t }) => {
  const { classPath, joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  const { page } = yui
  // Long enough away for the board to be loaded again on returning.
  await page.clock.install()
  await page.goto(`${classPath}/project`)
  const heading = page.getByRole('heading', { name: t('project.myTasks') })
  await expect(heading).toBeVisible()
  // The phone says it is online, but nothing gets through.
  let asked = 0
  await page.route('**/*', (route) => {
    asked += 1
    return route.abort('internetdisconnected')
  })
  await page.clock.fastForward(60_000)
  await page.evaluate(() => {
    ;(window as Window & { same?: boolean }).same = true
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect.poll(() => asked).toBeGreaterThan(0)
  await page.waitForTimeout(500)
  await expect(heading).toBeVisible()
  expect(await page.evaluate(() => (window as Window & { same?: boolean }).same), 'the same page').toBe(true)
})
