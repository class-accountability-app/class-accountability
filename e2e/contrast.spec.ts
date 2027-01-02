import { addTask, button, expect, newClass, newTeam, taskRow, test } from './helpers'

// Windows' high-contrast themes (0078): the browser drops every fill and every
// shadow, and most of the app's edges are shadows.
test('in high contrast a button has an edge, a choice shows and a bar fills', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  const { page } = yui
  const mine = taskRow(page, 'Slides')
  await button(mine, t('project.log.open')).click()
  await mine.getByLabel(t('project.log.amountCount', { unit: 'p' })).fill('4')
  await button(mine, t('project.log.submit')).click()
  await expect(mine.getByText(t('project.valueCount', { total: '4', target: '10', unit: 'p' })).first()).toBeVisible()

  await page.emulateMedia({ forcedColors: 'active' })
  const look = (el: Element) => {
    const style = getComputedStyle(el)
    return { edge: parseFloat(style.borderTopWidth), line: style.borderTopColor, fill: style.backgroundColor }
  }
  const log = await button(mine, t('project.log.open')).evaluate(look)
  expect(log.edge, 'the ＋記録 button has an edge').toBeGreaterThan(0)
  const bar = mine.getByRole('progressbar').first()
  expect((await bar.evaluate(look)).edge).toBeGreaterThan(0)
  expect((await bar.locator('.progress-bar-fill').evaluate(look)).fill, 'the bar is filled').not.toBe((await bar.evaluate(look)).fill)

  await page.goto('/settings')
  const language = page.getByRole('group', { name: t('settings.languageHeading') })
  const chosen = await language.locator('[aria-pressed="true"]').evaluate(look)
  const other = await language.locator('[aria-pressed="false"]').evaluate(look)
  expect(chosen.fill, 'the language that is on').not.toBe(other.fill)
  await page.emulateMedia({ forcedColors: null })
})
