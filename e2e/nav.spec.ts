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
  expect(await distance('settings')).toBeLessThan(1)

  await page.goBack()
  await expect(tab('home')).toHaveAttribute('aria-current', 'page')
  expect(await distance('home')).toBeLessThan(1)
})
