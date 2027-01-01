import type { Page } from '@playwright/test'
import { addTask, button, expect, expectAccessible, expectNoSidewaysScroll, joinTeam, newClass, newTeam, taskRow, test } from './helpers'

// The small buttons look 36px tall. What can be tapped is 44px, and it is theirs
// alone: 3px above and below the edge still answer, whatever stands next to it.
async function tapAreas(page: Page) {
  return page.evaluate(() => {
    const wrong: string[] = []
    let count = 0
    for (const el of document.querySelectorAll<HTMLElement>('main .btn-small')) {
      if (!el.checkVisibility()) continue
      el.scrollIntoView({ block: 'center' })
      count++
      const box = el.getBoundingClientRect()
      const name = el.textContent!.trim()
      if (box.height < 36 || box.width < 44) wrong.push(`${name}: ${box.width} × ${box.height}`)
      for (const y of [box.top - 3, box.bottom + 3]) {
        const hit = document.elementFromPoint(box.left + box.width / 2, y)
        if (!hit || !(el.contains(hit) || (el.tagName === 'SPAN' && el.closest('button')?.contains(hit)))) wrong.push(`${name}: a tap at ${y - box.top} misses`)
      }
    }
    return { count, wrong }
  })
}

// The actions that still look like underlined words.
const underlined = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('main a, main button, main summary')]
      .filter((el) => el.checkVisibility() && !el.closest('table'))
      .filter((el) => [el, ...el.querySelectorAll('*')].some((x) => getComputedStyle(x).textDecorationLine === 'underline'))
      .map((el) => el.textContent!.trim())
  )

test('the small actions on the board are buttons, easy to tap', async ({ signUp, t, isMobile }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  await joinTeam(signUp, t, teamPath, 'Ken')
  const { page } = yui
  await page.reload()
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  await addTask(yui, t, { title: 'Script', characters: { goal: 2000 } })

  // Everything that opens, open: the help on a task, the invite, the order.
  const renew = button(page, t('teamInvite.renew'))
  if (!(await renew.isVisible())) await page.getByText(t('teamInvite.heading'), { exact: true }).click()
  await expect(renew).toHaveAccessibleDescription(t('teamInvite.renewWarn'))
  const row = taskRow(page, 'Slides')
  await row.getByText(t('project.more'), { exact: true }).click()
  await row.getByText(t('project.stuck.open'), { exact: true }).click()
  await expect(row.getByLabel(t('project.stuck.label'))).toBeVisible()
  await page.getByText(t('planning.orderHeading'), { exact: true }).click()
  await expect(button(page, t('planning.orderAdd'))).toBeVisible()

  const { count, wrong } = await tapAreas(page)
  expect(wrong).toEqual([])
  expect(count).toBeGreaterThan(10)
  // A link inside a sentence stays a link. On a phone it is folded away.
  expect(await underlined(page)).toEqual(isMobile ? [] : [t('teamStatus.settings')])
  await expectAccessible(page, 'the board with its small buttons')
  await expectNoSidewaysScroll(page)

  await page.getByRole('link', { name: t('project.toClassPage'), exact: true }).click()
  await page.waitForURL(/\/classes\/[0-9a-f-]{36}$/)
})
