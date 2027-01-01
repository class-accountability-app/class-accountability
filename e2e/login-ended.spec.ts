import type { Page } from '@playwright/test'
import { addTask, asDatabaseOwner, button, expect, expectAccessible, newClass, newTeam, taskRow, test, type Words } from './helpers'
import { LOGIN_CODE } from './settings.mjs'

// A login that ends while a page is open (lib/login-ended.ts): the page and
// what was typed stay, and the person logs in again in a pop-up on top of it.

// As when the browser clears its cookies, or after signing out in another tab.
const endLogin = (page: Page) => page.context().clearCookies()

async function logInAgain(page: Page, t: Words) {
  await button(page, t('loginAgain.open')).first().click()
  const popUp = page.getByRole('dialog', { name: t('loginAgain.title') })
  await expectAccessible(page, 'the login on top of a page')
  await button(popUp, t('login.submit')).click()
  const code = popUp.getByLabel(t('login.codeLabel'))
  await expect(code).toBeFocused()
  await expectAccessible(page, 'the code on top of a page')
  // A wrong one first: the pop-up stays.
  await code.fill('111111')
  await expect(popUp.getByText(t('errors.codeInvalid'))).toBeVisible()
  await code.fill(LOGIN_CODE)
  await expect(popUp).toBeHidden()
}

test('a form keeps what was typed when the login has ended, and is sent after logging in again', async ({ signUp, t }) => {
  const { teacher, classPath, joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  const { page } = yui
  const board = `${classPath}/project`
  const ended = page.getByText(t('errors.signedOut'))

  await page.goto(`${board}/checkin`)
  const note = page.getByLabel(t('project.checkin.noteLabel'))
  await note.fill('The charts come next week.')
  await endLogin(page)
  await button(page, t('project.checkin.send')).click()
  await expect(ended).toBeVisible()
  await expect(note).toHaveValue('The charts come next week.')
  await expect(button(page, t('loginAgain.open'))).toBeInViewport({ ratio: 1 })
  await expectAccessible(page, 'a form whose login has ended')
  // Coming back from the mail app doesn't load the page again.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await logInAgain(page, t)
  await expect(page.getByText(t('errors.loggedInAgain'))).toBeFocused()
  await expect(note).toHaveValue('The charts come next week.')
  await button(page, t('project.checkin.send')).click()
  await page.waitForURL((url) => !url.pathname.endsWith('/checkin'))
  await expect(page.getByText('The charts come next week.')).toBeVisible()

  // ＋記録 waits for the login too. Kept for later, /login would clear it.
  await page.goto(board)
  const mine = taskRow(page, 'Slides')
  await button(mine, t('project.log.open')).click()
  await mine.getByLabel(t('project.log.amountCount', { unit: 'p' })).fill('4')
  await endLogin(page)
  await button(mine, t('project.log.submit')).click()
  await expect(ended).toBeVisible()
  await logInAgain(page, t)
  await button(mine, t('project.log.submit')).click()
  await expect(mine.getByText(t('project.valueCount', { total: '4', target: '10', unit: 'p' })).first()).toBeVisible()

  // A teacher's tools are behind the same answer. Here the email's button logs
  // in, in another tab; coming back to this one is enough.
  const news = teacher.page.getByLabel(t('organizer.announceLabel'))
  await news.fill('Bring your laptop on Friday')
  const login = await teacher.page.context().storageState()
  await endLogin(teacher.page)
  await button(teacher.page, t('organizer.announceSend')).click()
  await button(teacher.page, t('loginAgain.open')).click()
  const popUp = teacher.page.getByRole('dialog', { name: t('loginAgain.title') })
  await expect(popUp).toBeVisible()
  await teacher.page.context().addCookies(login.cookies)
  await teacher.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(popUp).toBeHidden()
  await expect(news).toHaveValue('Bring your laptop on Friday')
  await button(teacher.page, t('organizer.announceSend')).click()
  await expect(button(teacher.page, t('organizer.announceDelete'))).toBeVisible()
})

test('coming back after the login ended in another tab keeps what was typed', async ({ signUp, t }) => {
  const { teacher, classPath, joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  // Away for so long that the page is loaded again behind the one on the
  // screen (lib/kept-pages.ts), which starts with asking whether anyone answers.
  const comeBack = async (page: Page) => {
    await page.clock.setFixedTime(Date.now() + 60_000)
    const asked = page.waitForResponse((r) => new URL(r.url()).pathname === '/offline.html')
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await asked
  }

  const { page } = yui
  await page.goto(`${classPath}/project`)
  const mine = taskRow(page, 'Slides')
  await button(mine, t('project.log.open')).click()
  const amount = mine.getByLabel(t('project.log.amountCount', { unit: 'p' }))
  await amount.fill('4')
  // The cursor is no longer in the field.
  await amount.blur()
  await endLogin(page)
  await comeBack(page)
  await page.waitForTimeout(1000)
  await expect(amount).toHaveValue('4')
  await button(mine, t('project.log.submit')).click()
  await expect(page.getByText(t('errors.signedOut'))).toBeVisible()
  await expect(amount).toHaveValue('4')

  // Nothing typed: the page is left, for the next person at a shared computer.
  await teacher.page.goto(classPath)
  await expect(teacher.page.getByLabel(t('organizer.announceLabel'))).toBeVisible()
  await endLogin(teacher.page)
  await comeBack(teacher.page)
  await teacher.page.waitForURL(/\/login/)
})

// The writing page of a new task, opened fresh.
async function startWriting(page: Page, t: Words) {
  await taskRow(page, 'Script').getByRole('link', { name: t('project.keepWriting') }).click()
  await page.waitForURL(/\/write$/)
  const text = page.getByRole('textbox', { name: t('editor.label') })
  await text.click()
  return text
}

test('the writing page saves by itself after logging in again', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Script', characters: { goal: 100 } })
  const { page } = yui
  const text = await startWriting(page, t)
  await endLogin(page)
  await page.keyboard.type('secret words')
  await page.keyboard.press('Control+s')
  await expect(page.getByText(t('errors.signedOut'))).toBeVisible()
  await expectAccessible(page, 'the writing page whose login has ended')
  await logInAgain(page, t)
  await expect(page.getByText(t('editor.status.saved', { time: '|' }).split('|')[0]).first()).toBeVisible()
  await page.reload()
  await expect(text).toHaveText('secret words')
})

test('the writing page says why the text can no longer be saved, and hands it over', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Script', characters: { goal: 100 } })
  const { page } = yui
  const text = await startWriting(page, t)
  await page.keyboard.type('one ')
  await page.keyboard.press('Control+s')
  const saved = page.getByText(t('editor.status.saved', { time: '|' }).split('|')[0]).first()
  await expect(saved).toBeVisible()
  const mine = `(select id from auth.users where email = :'email')`

  const cases = [
    ['documentNotMine', `update public.project_tasks set owner_id = null where title = 'Script' and owner_id = ${mine};`,
      `update public.project_tasks set owner_id = ${mine} where title = 'Script' and project_id in (select id from public.projects where created_by = ${mine});`],
    ['documentFinished', `update public.projects set status = 'done', finished_at = now() where created_by = ${mine};`,
      `update public.projects set status = 'active', finished_at = null where created_by = ${mine};`],
    ['documentTaskGone', `delete from public.project_tasks where title = 'Script' and owner_id = ${mine};`, null],
  ] as const
  for (const [reason, happens, back] of cases) {
    await page.reload()
    await text.click()
    await page.keyboard.press('Control+End')
    asDatabaseOwner(yui, `set session_replication_role = replica; ${happens}`)
    await page.keyboard.type('two ')
    await page.keyboard.press('Control+s')
    await expect(page.getByText(t(`errors.${reason}`))).toBeVisible()
    await expectAccessible(page, `the writing page: ${reason}`)
    if (back) {
      // Undone: what was typed is still on this device, and is offered back.
      asDatabaseOwner(yui, `set session_replication_role = replica; ${back}`)
      page.once('dialog', (dialog) => dialog.accept())
      await page.reload()
      const version = () =>
        Number(asDatabaseOwner(yui, `select d.version from public.task_documents d where d.user_id = ${mine};`))
      const before = version()
      await button(page, t('editor.draft.restore')).click()
      // Stored, or the next reload would offer it once more in the middle of
      // the typing below.
      await expect.poll(version).toBe(before + 1)
      await expect(saved).toBeVisible()
    }
  }
  // The text leaves as a Word file, made from what is on the screen.
  await button(page, t('editor.export.open')).click()
  const file = page.waitForEvent('download')
  await button(page, t('editor.export.word')).click()
  expect((await file).suggestedFilename()).toMatch(/\.docx$/)
})
