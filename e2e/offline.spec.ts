import { addTask, button, expect, newClass, newTeam, taskRow, test } from './helpers'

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
