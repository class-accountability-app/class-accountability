import type { Locator, Page } from '@playwright/test'
import { addTask, button, expect, joinTeam, newClass, newTeam, taskRow, test } from './helpers'

// Everything here is done with Enter, Tab and the arrow keys. A button that is
// replaced by a form or a question must hand the focus on, and get it back:
// otherwise the next Tab starts at the top of the page.
async function press(target: Locator) {
  await target.focus()
  await target.press('Enter')
}

// The focus is on `step`, or on a field in it (computers with a mouse).
async function expectFocusIn(step: Locator) {
  await expect.poll(() => step.evaluate((el) => el.contains(document.activeElement))).toBe(true)
}

// Opens, checks the focus went along, backs out, checks it came back.
async function opensAndCloses(page: Page, opener: Locator, step: Locator, cancel: Locator) {
  await press(opener)
  await expectFocusIn(step)
  await press(cancel)
  await expect(opener).toBeFocused()
}

test('a student’s board keeps the keyboard’s place', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  await joinTeam(signUp, t, teamPath, 'Ken')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  const { page } = yui
  const mine = taskRow(page, 'Slides')
  const cancel = t('common.cancel')
  const myTasks = page.locator('#my-tasks-heading')

  // ＋記録
  const log = button(mine, t('project.log.open'))
  const logForm = mine.getByRole('form', { name: t('project.log.heading', { title: 'Slides' }) })
  await opensAndCloses(page, log, logForm, button(mine, cancel))
  await press(log)
  await mine.getByLabel(t('project.log.amountCount', { unit: 'p' })).fill('4')
  await press(button(mine, t('project.log.submit')))
  await expect(mine.getByText(t('project.log.saved'))).toBeVisible()
  await expect(log).toBeFocused()

  // The team's name
  const naming = page.getByRole('form', { name: t('teamName.giveName') })
  await opensAndCloses(page, button(page, t('teamName.giveName')), naming, button(naming, t('teamName.cancel')))
  await press(button(page, t('teamName.giveName')))
  await naming.getByLabel(t('teamName.label'), { exact: true }).fill('Team Sakura')
  await press(button(naming, t('teamName.save')))
  await expect(button(page, t('teamName.rename'))).toBeFocused()

  // 声かけ
  const nudge = button(page, t('nudges.open'))
  const nudgeForm = page.getByRole('form', { name: t('nudges.open') })
  await opensAndCloses(page, nudge, nudgeForm, button(nudgeForm, cancel))
  await press(nudge)
  await nudgeForm.getByLabel(t('nudges.messageLabel')).fill('Hi')
  await press(button(nudgeForm, t('nudges.submit')))
  await expect(page.getByText(t('nudges.sent'))).toBeVisible()
  await expect(nudge).toBeFocused()

  // The entry that finishes the task takes the form away.
  await press(log)
  await mine.getByLabel(t('project.log.amountCount', { unit: 'p' })).fill('6')
  await press(button(mine, t('project.log.submit')))
  await expect(log).toHaveCount(0)
  await expect(myTasks).toBeFocused()

  // プロジェクトを完了する
  const finish = button(page, t('project.finish.button'))
  const question = page.getByRole('group', { name: t('project.finish.confirmTitle') })
  await opensAndCloses(page, finish, question, button(question, t('project.finish.cancel')))
  await press(finish)
  await press(button(question, t('project.finish.confirm')))
  await expect(question).toHaveCount(0)
  await expect(page.locator('#main')).toBeFocused()
})

test('handing out tasks keeps the keyboard’s place', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  await joinTeam(signUp, t, teamPath, 'Ken')
  const { page } = yui
  await page.reload()
  await button(page, t('project.templateAdd')).click()
  const share = button(page, t('project.shareOut.open'))
  const question = page.getByRole('group', { name: t('project.shareOut.open') })
  await opensAndCloses(page, share, question, button(question, t('common.cancel')))
  await press(share)
  await press(button(question, t('project.shareOut.submit')))
  await expect(question).toHaveCount(0)
  await expect(share).toHaveCount(0)
  await expect(page.locator('#members-heading')).toBeFocused()
})

test('a teacher’s steps keep the keyboard’s place', async ({ signUp, t }) => {
  // Registering, asked in 設定
  const { page: settings } = await signUp('Sora')
  await settings.goto('/settings')
  const step = settings.getByRole('group', { name: t('settings.teacher.confirmTitle') })
  await opensAndCloses(settings, button(settings, t('settings.teacher.open')), step, button(step, t('settings.teacher.cancel')))

  // Taking a project off the class's list
  const { teacher } = await newClass(signUp, t)
  const { page } = teacher
  const heading = page.locator('#class-projects-heading')
  const list = page.locator('section[aria-labelledby="class-projects-heading"]')
  await list.getByLabel(t('classProject.nameLabel')).fill('Tea survey')
  await button(list, t('classProject.addSave')).click()
  const row = list.locator('details').filter({ hasText: 'Tea survey' }).first()
  await row.locator('summary').press('Enter')
  const remove = button(row, t('classProject.remove'))
  const sure = row.getByText(t('classProject.removeConfirm'))
  await press(remove)
  await expect(sure).toBeFocused()
  await press(button(row, t('classProject.cancel')))
  await expect(remove).toBeFocused()
  await press(remove)
  await press(button(row, t('classProject.removeYes')))
  await expect(remove).toHaveCount(0)
  await expect(heading).toBeFocused()
})

test('the versions of a text can be read and restored with the keyboard', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Script', characters: { goal: 5000 } })
  const { page } = yui
  await taskRow(page, 'Script').getByRole('link', { name: t('project.keepWriting') }).click()
  await page.waitForURL(/\/write$/)
  await page.getByRole('textbox', { name: t('editor.label') }).click()
  for (let n = 1; n <= 60; n++) {
    await page.keyboard.insertText(`line ${n}`)
    await page.keyboard.press('Enter')
  }
  await page.keyboard.press('Control+s')
  await expect(page.getByText(t('editor.status.saved', { time: '|' }).split('|')[0]).first()).toBeVisible()

  const opener = button(page, t('editor.history.open'))
  await press(opener)
  const dialog = page.getByRole('dialog')
  await press(dialog.getByRole('button', { name: t('editor.history.preview') }).first())
  await expect(dialog.getByRole('heading').first()).toBeFocused()

  // Two Tabs on (past 「閉じる」) is the text, and the keys scroll it.
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  const text = dialog.getByRole('region')
  await expect(text).toBeFocused()
  await page.keyboard.press('End')
  await expect.poll(() => text.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)

  const restore = button(dialog, t('editor.history.restore'))
  const question = dialog.getByRole('group', { name: t('editor.history.restoreConfirm') })
  await opensAndCloses(page, restore, question, button(question, t('editor.history.restoreNo')))
  await press(restore)
  await press(button(question, t('editor.history.restoreYes')))
  await expect(dialog).toHaveCount(0)
  await expect(opener).toBeFocused()
})
