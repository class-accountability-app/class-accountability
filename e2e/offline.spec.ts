import { addTask, button, expect, expectAccessible, joinTeam, newClass, newTeam, setUsedToday, taskRow, test } from './helpers'

test('entries made without a connection are sent once, on reconnecting or the next visit', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  const { page } = yui
  const connection = page.context()
  const mine = taskRow(page, 'Slides')
  const total = (count: string) => mine.getByText(t('project.valueCount', { total: count, target: '10', unit: 'p' })).first()
  const log = async (amount: string) => {
    await button(mine, t('project.log.open')).click()
    await mine.getByLabel(t('project.log.amountCount', { unit: 'p' })).fill(amount)
    await button(mine, t('project.log.submit')).click()
  }
  await expect(total('0')).toBeVisible()

  // The page is open when the connection comes back.
  await connection.setOffline(true)
  await log('4')
  await expect(mine.getByText(t('project.log.queued'))).toBeVisible()
  await expect(total('0')).toBeVisible()
  await connection.setOffline(false)
  await expect(total('4')).toBeVisible()

  // The page was closed by then: the entry goes out when the board is opened.
  const board = page.url()
  await connection.setOffline(true)
  await log('3')
  await expect(mine.getByText(t('project.log.queued'))).toBeVisible()
  await page.goto('about:blank')
  await connection.setOffline(false)
  await page.goto(board)
  await expect(total('7')).toBeVisible()

  // Nothing is left to send: opening the board again adds nothing.
  await page.reload()
  await expect(total('7')).toBeVisible()
  await expect.poll(() => page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('study-pods-offline')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const all = open.result.transaction('logs').objectStore('logs').count()
      all.onsuccess = () => { open.result.close(); resolve(all.result) }
    }
  }))).toBe(0)
})

// A bookmark or the browser's own suggestion. The login page clears what waits
// on the device, for the next person at a shared computer.
test('the login page, opened while still logged in, leads on and loses nothing', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  const { page } = yui
  const board = new URL(page.url()).pathname
  const mine = taskRow(page, 'Slides')
  await page.context().setOffline(true)
  await button(mine, t('project.log.open')).click()
  await mine.getByLabel(t('project.log.amountCount', { unit: 'p' })).fill('4')
  await button(mine, t('project.log.submit')).click()
  await expect(mine.getByText(t('project.log.queued'))).toBeVisible()
  await page.goto('about:blank')
  await page.context().setOffline(false)

  await page.goto('/login')
  await expect(page).toHaveURL((url) => url.pathname === '/')
  await expect(page.getByText(t('project.valueCount', { total: '4', target: '10', unit: 'p' })).first()).toBeVisible()

  // To the page somebody was heading for, and never to another site.
  await page.goto(`/login?next=${encodeURIComponent(board)}`)
  await expect(page).toHaveURL((url) => url.pathname === board)
  await expect(mine).toBeVisible()
  await page.goto(`/login?next=${encodeURIComponent('//evil.example')}`)
  await expect(page).toHaveURL((url) => url.pathname === '/')
})

test('an entry the server fails to save stays on the phone and is sent later', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  const { page } = yui
  const mine = taskRow(page, 'Slides')
  const total = (count: string) => mine.getByText(t('project.valueCount', { total: count, target: '10', unit: 'p' })).first()

  // One more than the largest integer: the database fails with an error the
  // app doesn't know, for this person only.
  setUsedToday(yui, 'progress', 2_147_483_647)
  await page.context().setOffline(true)
  await button(mine, t('project.log.open')).click()
  await mine.getByLabel(t('project.log.amountCount', { unit: 'p' })).fill('4')
  await button(mine, t('project.log.submit')).click()
  await expect(mine.getByText(t('project.log.queued'))).toBeVisible()
  const failed = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/project'))
  await page.context().setOffline(false)
  expect((await failed).status()).toBe(200)
  await (await failed).finished()
  await expect(total('0')).toBeVisible()

  setUsedToday(yui, 'progress', 0)
  await page.reload()
  await expect(total('4')).toBeVisible()
})

test('an entry that can never be sent is shown until the student has read it', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  const { page: ken } = await joinTeam(signUp, t, teamPath, 'Ken')
  const { page } = yui
  const mine = taskRow(page, 'Slides')
  const notice = page.getByRole('status').filter({ hasText: t('refusedEntries.title') })

  await page.context().setOffline(true)
  await button(mine, t('project.log.open')).click()
  await mine.getByLabel(t('project.log.amountCount', { unit: 'p' })).fill('4')
  await mine.getByLabel(t('project.log.noteLabel')).fill('pages 1 to 4')
  await button(mine, t('project.log.submit')).click()
  await expect(mine.getByText(t('project.log.queued'))).toBeVisible()
  await expect(notice).toHaveCount(0)

  // Meanwhile Ken finishes the project, so nothing can be logged in it.
  await button(ken, t('project.finish.button')).click()
  await button(ken, t('project.finish.confirm')).click()
  await expect(ken.getByRole('heading', { name: t('project.nextTitle') })).toBeVisible()

  await page.context().setOffline(false)
  await expect(notice.getByText(t('refusedEntries.entry', { title: 'Slides', amount: '4' }))).toBeVisible()
  await expect(notice.getByText(t('refusedEntries.memo', { note: 'pages 1 to 4' }))).toBeVisible()
  await expect(notice.getByText(t('refusedEntries.reason.finished'))).toBeVisible()
  await expect(page.getByRole('heading', { name: t('project.nextTitle') })).toBeVisible()
  // On the screen, also for someone who is further down the board.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await expect(button(notice, t('refusedEntries.ok'))).toBeInViewport({ ratio: 1 })
  await expectAccessible(page, 'the note about an entry that couldn’t be sent')

  // It waits for the student, also on Home, and is gone once confirmed.
  await page.goto('/')
  await expect(notice).toBeVisible()
  await button(notice, t('refusedEntries.ok')).click()
  await expect(notice).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading', { name: t('home.greeting', { name: 'Yui' }) })).toBeVisible()
  await expect(notice).toHaveCount(0)
})

test('an entry that waited more than a week isn’t sent, and says so', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 10 } })
  const { page } = yui
  const mine = taskRow(page, 'Slides')
  await page.context().setOffline(true)
  await button(mine, t('project.log.open')).click()
  await mine.getByLabel(t('project.log.amountCount', { unit: 'p' })).fill('4')
  await button(mine, t('project.log.submit')).click()
  await expect(mine.getByText(t('project.log.queued'))).toBeVisible()

  // Eight days pass.
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('study-pods-offline')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const tx = open.result.transaction('logs', 'readwrite')
          const store = tx.objectStore('logs')
          const all = store.getAll()
          all.onsuccess = () => all.result.forEach((entry) => store.put({ ...entry, queuedAt: entry.queuedAt - 8 * 86_400_000 }))
          tx.oncomplete = () => {
            open.result.close()
            resolve()
          }
        }
      })
  )
  await page.context().setOffline(false)
  const notice = page.getByRole('status').filter({ hasText: t('refusedEntries.title') })
  await expect(notice.getByText(t('refusedEntries.entry', { title: 'Slides', amount: '4' }))).toBeVisible()
  await expect(notice.getByText(t('refusedEntries.reason.tooOld'))).toBeVisible()
  await page.reload()
  await expect(notice, 'it waits for the student').toBeVisible()
  await expect(mine.getByText('0 / 10')).toBeVisible()
  await button(notice, t('refusedEntries.ok')).click()
  await expect(notice).toHaveCount(0)
})
