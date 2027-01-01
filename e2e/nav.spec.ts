import type { Locator } from '@playwright/test'
import { expect, test } from './helpers'

test('the menu’s pill goes to the tab that was opened, and back again', async ({ signUp, t }) => {
  const { page } = await signUp('Yui')
  await page.goto('/')
  const tab = (id: string) => page.getByRole('navigation', { name: t('nav.main') }).getByRole('link', { name: t(`nav.tabs.${id}`), exact: true })
  // How far the visible pill's middle is from this tab's icon, in pixels.
  const distance = async (id: string) => {
    const icon = (await tab(id).locator('.tab-icon').boundingBox())!
    const pill = (await page.locator('.tab-pill > span:first-child').filter({ visible: true }).boundingBox())!
    return Math.hypot(icon.x + icon.width / 2 - pill.x - pill.width / 2, icon.y + icon.height / 2 - pill.y - pill.height / 2)
  }
  await expect(tab('home')).toHaveAttribute('aria-current', 'page')
  expect(await distance('home')).toBeLessThan(1)

  await tab('settings').click()
  await expect(tab('settings')).toHaveAttribute('aria-current', 'page')
  await expect(tab('home')).not.toHaveAttribute('aria-current')
  // The browser's tab says which page this is.
  await expect(page).toHaveTitle(t('metadata.titleTemplate', { name: t('pageTitles.settings') }))
  expect(await distance('settings')).toBeLessThan(1)

  await page.goBack()
  await expect(tab('home')).toHaveAttribute('aria-current', 'page')
  expect(await distance('home')).toBeLessThan(1)
})

test('with larger text set in the browser, the menu and the switches stay whole', async ({ signUp, t }) => {
  const { page } = await signUp('Yui')
  await page.goto('/settings')
  const menu = page.getByRole('navigation', { name: t('nav.main') })
  type Box = { x: number; y: number; width: number; height: number }
  const box = async (what: Locator) => (await what.boundingBox())!
  const inside = (small: Box, big: Box) =>
    small.x >= big.x - 1 && small.y >= big.y - 1 && small.x + small.width <= big.x + big.width + 1 && small.y + small.height <= big.y + big.height + 1

  // Under reduced motion every change is a transition of 0.01 ms, the size of
  // the text too, and that takes a few frames to reach the menu. A browser with
  // larger text has it from the start.
  await page.addStyleTag({ content: '* { transition-property: none !important }' })
  for (const size of ['100%', '125%', '150%', '200%']) {
    await page.evaluate((size) => (document.documentElement.style.fontSize = size), size)
    const bar = await box(menu)
    for (const tab of await menu.getByRole('link').all()) {
      // Everything in a tab, its words too, is on the dark menu.
      const words = await tab.evaluate((link) => {
        const range = document.createRange()
        range.selectNodeContents(link)
        const { x, y, width, height } = range.getBoundingClientRect()
        return { x, y, width, height }
      })
      expect(inside(words, bar), `${await tab.innerText()} is in the menu at ${size}`).toBe(true)
    }
    const icon = await box(menu.locator('[aria-current="page"] .tab-icon'))
    const pill = await box(menu.locator('.tab-pill > span:first-child'))
    expect(Math.hypot(icon.x + icon.width / 2 - pill.x - pill.width / 2, icon.y + icon.height / 2 - pill.y - pill.height / 2), `the pill at ${size}`).toBeLessThan(1)
    // The side menu stands beside the page, not on it (on phones the bar floats over it).
    const heading = await box(page.getByRole('heading', { level: 1 }))
    if (bar.y < heading.y) expect(bar.x + bar.width, `the menu at ${size}`).toBeLessThanOrEqual(heading.x)
    const online = page.getByRole('switch', { name: t('settings.online.label') })
    expect(inside(await box(online.locator('span')), await box(online)), `the switch at ${size}`).toBe(true)
  }
})
