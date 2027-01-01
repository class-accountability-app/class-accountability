import type { Page } from '@playwright/test'
import { addTask, button, expect, newClass, newTeam, taskRow, test } from './helpers'

// The other tests run with reduced motion. These look at the motion itself.
test.use({ contextOptions: { reducedMotion: 'no-preference' } })

// Writes down every animation that starts, and what the page shows whenever it
// changes. Nothing here depends on how fast the computer is.
async function watch(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { started: string[]; seen: { at: number; title: string; loading: boolean }[]; tapped: number }
    w.started = []
    w.seen = []
    document.addEventListener('animationstart', (e) => w.started.push(e.animationName), true)
    document.addEventListener('click', () => (w.tapped = performance.now()), true)
    new MutationObserver(() => {
      const titles = [...document.querySelectorAll('main h1')].map((h) => h.textContent)
      w.seen.push({ at: performance.now() - w.tapped, title: titles.join(' + '), loading: !!document.querySelector('main [aria-busy="true"]') })
    }).observe(document.querySelector('main')!, { childList: true, subtree: true })
  })
  return {
    started: () => page.evaluate(() => (window as unknown as { started: string[] }).started),
    seen: () => page.evaluate(() => (window as unknown as { seen: { at: number; title: string; loading: boolean }[] }).seen),
  }
}

test('a tab goes from one page straight to the next, and shows it is loading only when that is slow', async ({ signUp, t }) => {
  const { page } = await signUp('Yui')
  // The app fetches a tab's loading page ahead of the tap. Before it is here,
  // the old page simply stays until the new one comes.
  const ready = page.waitForEvent('requestfinished', (r) => {
    const headers = r.headers()
    return new URL(r.url()).pathname === '/nudges' && !!headers['next-router-prefetch'] && !headers['next-router-segment-prefetch']
  })
  await page.goto('/settings')
  await ready
  const tab = (id: string) => page.getByRole('navigation', { name: t('nav.main') }).getByRole('link', { name: t(`nav.tabs.${id}`), exact: true })
  const settings = await page.getByRole('main').getByRole('heading', { level: 1 }).innerText()
  // The answer for the next page waits until the test lets it go.
  let answer = () => {}
  const asked = new Promise<void>((resolve) => (answer = resolve))
  await page.route(
    (url) => url.pathname === '/nudges' && url.searchParams.has('_rsc'),
    async (route) => {
      if (!route.request().headers()['next-router-prefetch']) await asked
      await route.continue()
    }
  )
  const { started, seen } = await watch(page)

  await tab('nudges').click()
  // The old page answers at once, together with the tab.
  const main = page.getByRole('main')
  await expect(main).toHaveCSS('opacity', '0.6')
  await expect(main.getByRole('heading', { level: 1 })).toHaveText(settings)
  const loading = page.getByRole('main').locator('[aria-busy="true"]')
  await expect(loading).toBeVisible()
  // The old page was there until then, and never together with the new one.
  const first = (await seen()).find((s) => s.loading || s.title !== settings)!
  expect(first).toMatchObject({ title: '', loading: true })
  expect(first.at).toBeGreaterThan(450)

  answer()
  await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible()
  await expect(loading).toHaveCount(0)
  expect((await seen()).filter((s) => s.title.includes(' + '))).toEqual([])
  expect(await started()).toContain('page-in')
  await expect(main).toHaveCSS('opacity', '1')
})

test('a tab is ready before the tap, but never without what I have changed', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student } = await newTeam(signUp, t, joinPath, 'Yui')
  const { page } = student
  await addTask(student, t, { title: 'Script', characters: { goal: 100 } })
  const tab = (id: string) => page.getByRole('navigation', { name: t('nav.main') }).getByRole('link', { name: t(`nav.tabs.${id}`), exact: true })
  const heading = page.getByRole('main').getByRole('heading', { level: 1 })

  // The other tabs load by themselves. From then on the server is not asked:
  // here it would never answer.
  const isLoad = (headers: Record<string, string>) => !!headers['rsc'] && !headers['next-router-prefetch']
  // The page before Home may still be loading its own, hence the referer.
  const ready = page.waitForEvent('requestfinished', (r) => {
    const headers = r.headers()
    return new URL(r.url()).pathname === '/settings' && isLoad(headers) && !!headers['referer'] && new URL(headers['referer']).pathname === '/'
  })
  await page.goto('/')
  await ready
  const settingsLoad = (url: URL) => url.pathname === '/settings' && url.searchParams.has('_rsc')
  await page.route(settingsLoad, (route) => (isLoad(route.request().headers()) ? undefined : route.continue()))
  await tab('settings').click()
  await expect(heading).toHaveText(t('settings.title'))
  await page.unroute(settingsLoad)

  // A new name: Home was kept with the old one.
  await page.getByLabel(t('settings.nameLabel')).fill('Yuka')
  await button(page, t('settings.save')).click()
  await expect(page.getByText(t('settings.saved'), { exact: true })).toBeVisible()
  await tab('home').click()
  await expect(heading).toContainText('Yuka')

  // Writing: the board was kept with a count of 0.
  await tab('classes').click()
  await taskRow(page, 'Script').getByRole('link', { name: t('project.keepWriting') }).click()
  await page.waitForURL(/\/write$/)
  await page.getByRole('textbox', { name: t('editor.label') }).click()
  await page.keyboard.type('secret words')
  await page.keyboard.press('Control+s')
  await expect(page.getByText(t('editor.status.saved', { time: '|' }).split('|')[0]).first()).toBeVisible()
  await page.getByRole('link', { name: t('editor.back') }).click()
  await page.waitForURL(/\/project$/)
  await expect(taskRow(page, 'Script').getByText(t('project.valueChars', { total: '11', target: '100' })).first()).toBeVisible()
})

test('a tab that was kept for a while is loaded again behind what it shows', async ({ signUp, t }) => {
  const { page } = await signUp('Yui')
  const heading = page.getByRole('main').getByRole('heading', { level: 1 })
  // The same person on another device.
  const other = await page.context().newPage()
  const rename = async (name: string) => {
    await other.goto('/settings')
    await other.getByLabel(t('settings.nameLabel')).fill(name)
    await button(other, t('settings.save')).click()
    await expect(other.getByText(t('settings.saved'), { exact: true })).toBeVisible()
  }
  const homeLoaded = page.waitForEvent('requestfinished', (r) => {
    const headers = r.headers()
    return new URL(r.url()).pathname === '/' && !!headers['rsc'] && !headers['next-router-prefetch']
  })
  await page.goto('/settings')
  await homeLoaded
  const start = Date.now()

  await rename('Yuka')
  await page.clock.setFixedTime(start + 60_000)
  await page.getByRole('navigation', { name: t('nav.main') }).getByRole('link', { name: t('nav.tabs.home'), exact: true }).click()
  await expect(heading).toContainText('Yuka')

  // Coming back to the app does the same for the page that is open.
  await rename('Yumi')
  await page.clock.setFixedTime(start + 120_000)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(heading).toContainText('Yumi')
})

test('pop-ups open and close with an animation', async ({ signUp, t }, info) => {
  const phone = info.project.name === 'phone-ja'
  // In a class: without one, Home has the form itself and no ＋ button.
  const { joinPath } = await newClass(signUp, t)
  const { page, email } = await signUp('Yui', { path: joinPath, invited: 'class' })
  await page.goto('/')
  const { started } = await watch(page)

  // The sheet: the same way out for ×, Esc and a click beside it.
  const sheet = page.getByRole('dialog', { name: t('joinClass.title') })
  for (const close of [() => button(sheet, t('joinClass.close')).click(), () => page.keyboard.press('Escape'), () => page.mouse.click(5, 5)]) {
    const before = (await started()).length
    await page.getByRole('main').getByRole('button', { name: t('joinClass.buttonCode') }).click()
    await expect.poll(async () => (await started()).slice(before)).toContain(phone ? 'sheet-in' : 'pop-in')
    await close()
    await expect(sheet).toBeHidden()
    expect((await started()).slice(before)).toContain(phone ? 'sheet-out' : 'pop-out')
  }
  // The keyboard's place is back on the button.
  await expect(page.getByRole('main').getByRole('button', { name: t('joinClass.buttonCode') })).toBeFocused()

  // The question before logging out: something is still waiting on this device.
  await page.goto('/settings')
  await page.evaluate(
    (note) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('study-pods-offline', 1)
        open.onupgradeneeded = () => open.result.createObjectStore('logs', { keyPath: 'clientId' })
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const save = open.result.transaction('logs', 'readwrite')
          save.objectStore('logs').put({ clientId: 'c', userId: 'u', classId: 'k', taskId: 't', amount: '1', note, queuedAt: Date.now() })
          save.oncomplete = () => {
            open.result.close()
            resolve()
          }
        }
      }),
    email
  )
  const settings = await watch(page)
  await button(page, t('nav.signOut')).filter({ visible: true }).first().click()
  const question = page.getByRole('dialog', { name: t('signOut.unsavedTitle') })
  await expect.poll(settings.started).toContain('pop-in')
  await button(question, t('signOut.cancel')).click()
  await expect(question).toBeHidden()
  expect(await settings.started()).toContain('pop-out')
})

test('the lists under a button open softly and close again', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t, 'Statistics 201')
  const other = await newClass(signUp, t, 'Economics 101')
  const { student } = await newTeam(signUp, t, joinPath, 'Yui')
  const { page } = student

  // The status of my own task, a real <select> with a styled list. Its
  // animation sends no events, so this looks at the style instead.
  await addTask(student, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  const status = taskRow(page, 'Slides').getByRole('combobox')
  const animation = () => status.evaluate((el) => getComputedStyle(el, '::picker(select)').animationName)
  expect(await animation()).toBe('none')
  await status.click()
  await expect.poll(animation).toBe('menu-in')
  // Clicked where it is on the screen, once it stands still: Playwright's own
  // click scrolls the page first, which closes the list.
  const box = await status.locator('option[value="doing"]').evaluate(async (el) => {
    let last = ''
    for (let same = 0; same < 5; ) {
      await new Promise((next) => requestAnimationFrame(next))
      const { x, y } = el.getBoundingClientRect()
      same = last === `${x} ${y}` ? same + 1 : 0
      last = `${x} ${y}`
    }
    const { x, y, width, height } = el.getBoundingClientRect()
    return { x: x + width / 2, y: y + height / 2 }
  })
  await page.mouse.click(box.x, box.y)
  await expect.poll(animation).toBe('none')
  await expect(status).toHaveValue('doing')
  await expect(status).toBeEnabled()
  await page.reload()
  await expect(status).toHaveValue('doing')

  await page.goto(other.joinPath)
  await button(page, t('join.submit')).click()
  await page.waitForURL(/\/classes\/[0-9a-f-]{36}/)

  const { started } = await watch(page)
  const switcher = page.locator('details.menu-details')
  const list = switcher.getByRole('link', { name: 'Statistics 201' })
  await switcher.locator('summary').click()
  await expect(list).toBeVisible()
  await expect.poll(started).toContain('menu-in')
  await switcher.locator('summary').click()
  await expect(list).toBeHidden()
  expect(await started()).toContain('menu-out')
})

test('a small button gives a little while it is pressed, and its arrow turns', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  const { page } = yui
  const more = taskRow(page, 'Slides').locator('summary').filter({ hasText: t('project.more') })
  await expect(more).toHaveCSS('scale', 'none')
  await expect(more.locator('svg')).toHaveCSS('rotate', 'none')
  await more.hover()
  await page.mouse.down()
  await expect(more).toHaveCSS('scale', '0.94')
  await page.mouse.up()
  await expect(more).toHaveCSS('scale', 'none')
  await expect(more.locator('svg')).toHaveCSS('rotate', '90deg')

  // With reduced motion it stays as it is.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await more.hover()
  await page.mouse.down()
  await expect(more).toHaveCSS('scale', 'none')
  await page.mouse.up()
})
