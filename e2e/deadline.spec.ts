import { addDaysYmd, tokyoToday } from '../lib/date'
import { addTask, button, expect, expectAccessible, expectNoSidewaysScroll, joinTeam, letDeadlinePass, newClass, newTeam, test } from './helpers'

test('a passed deadline asks what now, and any teammate can pick a new one', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  const { page } = await joinTeam(signUp, t, teamPath, 'Ken')
  const question = page.getByRole('heading', { name: t('project.deadlinePassed.title') })
  const checkIn = page.getByRole('link', { name: t('project.checkin.submit') })
  await expect(checkIn.first()).toBeVisible()
  await expect(question).toHaveCount(0)

  letDeadlinePass(yui)
  await page.reload()
  await expect(question).toBeVisible()
  await expect(checkIn).toHaveCount(0)
  await expectNoSidewaysScroll(page)
  await expectAccessible(page, 'the board after the deadline')

  await button(page, t('project.deadlinePassed.more')).click()
  const day = page.getByLabel(t('project.deadlinePassed.dateLabel'), { exact: true })
  await day.fill(addDaysYmd(tokyoToday(), -1))
  await button(page, t('project.deadlinePassed.save')).click()
  await expect(page.getByText(t('errors.deadlineInPast'))).toBeVisible()
  await expectAccessible(page, 'the new deadline with an error')

  await day.fill(addDaysYmd(tokyoToday(), 7))
  await button(page, t('project.deadlinePassed.save')).click()
  await expect(button(page, t('project.deadlinePassed.save'))).toHaveCount(0)
  await expect(page.getByText(t('project.daysLeft', { count: 7 }))).toBeVisible()
  await expect(checkIn.first()).toBeVisible()
})

test('a team can finish a project from Home once its deadline has passed', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  const { page } = yui
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  letDeadlinePass(yui)

  await page.goto('/')
  await button(page, t('project.deadlinePassed.finished')).click()
  await expect(page.getByText(t('project.deadlinePassed.openTasks', { count: 1 }))).toBeVisible()
  await expectNoSidewaysScroll(page)
  await expectAccessible(page, 'finishing a late project from Home')
  await button(page, t('project.finish.confirm')).click()
  await page.waitForURL(/\/project$/)
  await expect(page.getByRole('heading', { name: t('project.history.heading') })).toBeVisible()
})
