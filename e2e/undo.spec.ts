import { readFile } from 'node:fs/promises'
import { addTask, button, expect, joinTeam, newClass, newTeam, taskRow, test } from './helpers'

test('a wrong entry can be corrected, and the total follows', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  const row = taskRow(yui.page, 'Slides')
  await button(row, t('project.log.open')).click()
  await row.getByLabel(t('project.log.amountCount', { unit: 'p' })).fill('50')
  await button(row, t('project.log.submit')).click()
  await expect(yui.page.getByText(t('project.done.title'))).toBeVisible()
  await button(yui.page, t('project.done.close')).click()

  await row.getByRole('link', { name: `${t('project.editTask')} Slides` }).click()
  await yui.page.getByRole('button', { name: new RegExp(`^${t('taskEdit.entries.edit')} `) }).click()
  await yui.page.getByLabel(t('taskEdit.entries.amountCount', { unit: 'p' })).fill('5')
  await button(yui.page, t('taskEdit.entries.save')).click()
  await expect(yui.page.getByText(t('taskEdit.entries.reopened'))).toBeVisible()

  await yui.page.goBack()
  await expect(row.getByText(t('project.valueCount', { total: '5', target: '10', unit: 'p' })).first()).toBeVisible()
})

test('a person can download their own data, and nothing of a teammate’s', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  const ken = await joinTeam(signUp, t, teamPath, 'Ken')
  await addTask(ken, t, { title: 'Handout', count: { unit: 'p', goal: 5 } })

  await yui.page.goto('/settings')
  const saved = yui.page.waitForEvent('download')
  await yui.page.getByRole('link', { name: t('settings.myData') }).click()
  const file = await saved
  expect(file.suggestedFilename()).toMatch(/^study-pods-\d{4}-\d{2}-\d{2}\.txt$/)
  const text = await readFile(await file.path(), 'utf8')
  for (const mine of [yui.email, 'Yui', 'Slides', 'Statistics 201']) expect(text).toContain(mine)
  for (const theirs of [ken.email, 'Ken', 'Handout']) expect(text).not.toContain(theirs)

  const stranger = await signUp('Sora')
  await stranger.page.context().clearCookies()
  await stranger.page.goto('/settings/my-data')
  await expect(stranger.page).toHaveURL(/\/login/)
})

test('deleting an account takes the person out and leaves the team its task', async ({ signUp, t, locale }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  const ken = await joinTeam(signUp, t, teamPath, 'Ken')

  await yui.page.goto('/settings/delete-account')
  const submit = button(yui.page, t('deleteAccount.submit'))
  await expect(submit).toBeDisabled()
  await yui.page.getByLabel(t('deleteAccount.confirmLabel')).fill(locale?.startsWith('ja') ? '削除' : 'delete')
  await submit.click()
  await yui.page.waitForURL(/\?deleted=1$/)
  await yui.page.goto('/settings')
  await expect(yui.page).toHaveURL(/\/login/)

  await ken.page.reload()
  await expect(button(taskRow(ken.page, 'Slides'), t('project.claim'))).toBeVisible()
  await expect(ken.page.getByText('Yui')).toHaveCount(0)
})
