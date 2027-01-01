import { addTask, asDatabaseOwner, expect, expectNoSidewaysScroll, joinTeam, newClass, newTeam, taskRow, test } from './helpers'

test('writing is saved and counted, and only the writer can read it', async ({ signUp, t }) => {
  const { teacher, classPath, joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Script', characters: { goal: 100 } })

  await taskRow(yui.page, 'Script').getByRole('link', { name: t('project.keepWriting') }).click()
  await yui.page.waitForURL(/\/write$/)
  const writePath = new URL(yui.page.url()).pathname
  const text = yui.page.getByRole('textbox', { name: t('editor.label') })
  await text.click()
  // 11 characters: spaces aren't counted.
  await yui.page.keyboard.type('secret words')
  await yui.page.keyboard.press('Control+s')
  // The time is in the message, so only its first word.
  await expect(yui.page.getByText(t('editor.status.saved', { time: '|' }).split('|')[0]).first()).toBeVisible()
  await expectNoSidewaysScroll(yui.page)
  await yui.page.reload()
  await expect(text).toHaveText('secret words')

  const count = t('project.valueChars', { total: '11', target: '100' })
  await yui.page.goto(`${classPath}/project`)
  await expect(taskRow(yui.page, 'Script').getByText(count).first()).toBeVisible()
  // Writing has started the task (0073).
  await expect(taskRow(yui.page, 'Script').getByRole('combobox')).toHaveValue('doing')

  // A teammate sees the count. The writing page sends them back to the board.
  const ken = await joinTeam(signUp, t, teamPath, 'Ken')
  await expect(taskRow(ken.page, 'Script').getByText(count).first()).toBeVisible()
  await ken.page.goto(writePath)
  await expect(ken.page).toHaveURL(/\/project$/)
  expect(await ken.page.content()).not.toContain('secret words')

  // So does the teacher, on a board that says what is never shown.
  await teacher.page.reload()
  await teacher.page.getByRole('link', { name: t('teacher.openBoard') }).click()
  await expect(teacher.page.getByText(t('teacherBoard.notShown'))).toBeVisible()
  await expect(teacher.page.getByText(t('teacherBoard.writtenInApp')).first()).toBeVisible()
  await expect(teacher.page.getByText(t('project.status.doing'), { exact: true })).toBeVisible()
  expect(await teacher.page.content()).not.toContain('secret words')
})

test('a script that reaches its goal in a later save is done on the board', async ({ signUp, t }) => {
  const { classPath, joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Script', characters: { goal: 20 } })

  await taskRow(yui.page, 'Script').getByRole('link', { name: t('project.keepWriting') }).click()
  await yui.page.waitForURL(/\/write$/)
  const saved = yui.page.getByText(t('editor.status.saved', { time: '|' }).split('|')[0]).first()
  await yui.page.getByRole('textbox', { name: t('editor.label') }).click()

  // The first save is under the goal; the second one, in the same sitting, passes it.
  await yui.page.keyboard.type('0123456789')
  await yui.page.keyboard.press('Control+s')
  await expect(saved).toBeVisible()
  await yui.page.keyboard.type('0123456789')
  await yui.page.keyboard.press('Control+s')
  await expect(yui.page.getByText(t('project.done.title'))).toBeVisible()

  await yui.page.goto(`${classPath}/project`)
  await expect(taskRow(yui.page, 'Script').getByRole('combobox')).toHaveValue('done')
})

test('a saved text leaves no copy on the device, and typing at once is not interrupted', async ({ signUp, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Script', characters: { goal: 100 } })
  const { page } = yui
  await taskRow(page, 'Script').getByRole('link', { name: t('project.keepWriting') }).click()
  await page.waitForURL(/\/write$/)
  const text = page.getByRole('textbox', { name: t('editor.label') })
  // The copies on this device; `put` adds one, as an older release left it.
  const copies = (put?: object) =>
    page.evaluate(
      (put) =>
        new Promise<{ userId: string; targetId: string; rev: number }[]>((resolve, reject) => {
          const open = indexedDB.open('study-pods', 1)
          open.onupgradeneeded = () => open.result.createObjectStore('drafts')
          open.onerror = () => reject(open.error)
          open.onsuccess = () => {
            const store = open.result.transaction('drafts', 'readwrite').objectStore('drafts')
            if (put) store.put(put, `${(put as { userId: string }).userId}:${(put as { targetId: string }).targetId}`)
            const all = store.getAll()
            all.onsuccess = () => {
              open.result.close()
              resolve(all.result)
            }
          }
        }),
      put
    )

  const version = () =>
    Number(asDatabaseOwner(yui, `select d.version from public.task_documents d where d.user_id = (select id from auth.users where email = :'email');`))

  await text.click()
  await page.keyboard.type('one ')
  await expect.poll(async () => (await copies()).length).toBe(1)
  const [copy] = await copies()
  await page.keyboard.press('Control+s')
  const saved = page.getByText(t('editor.status.saved', { time: '|' }).split('|')[0]).first()
  await expect(saved).toBeVisible()
  await expect.poll(async () => (await copies()).length).toBe(0)

  // A copy is written 300 ms after the typing, and leaving the text saves it at
  // once. Here the copy can be made to take longer, so the save is always the
  // first of the two. Neither a later copy nor the one from before may stay.
  await page.evaluate(() => {
    const real = window.setTimeout
    const w = window as unknown as { copyAfter: number }
    w.copyAfter = 300
    window.setTimeout = ((f: () => void, ms?: number) => real(f, ms === 300 ? w.copyAfter : ms)) as typeof window.setTimeout
  })
  const copyAfter = (ms: number) => page.evaluate((ms) => void ((window as unknown as { copyAfter: number }).copyAfter = ms), ms)
  for (const copyBefore of [false, true]) {
    const before = version()
    await text.click()
    if (copyBefore) {
      await page.keyboard.type('a')
      await expect.poll(async () => (await copies()).length).toBe(1)
    }
    await copyAfter(1500)
    await page.keyboard.type('b')
    await text.blur()
    await expect.poll(version).toBeGreaterThan(before)
    await expect(saved).toBeVisible()
    await page.waitForTimeout(1600)
    expect(await copies()).toEqual([])
    await copyAfter(300)
  }

  // A copy of the saved text is there all the same, and the first answer of
  // the server is slow: whoever types meanwhile is not asked about it.
  await text.click()
  await page.keyboard.press('Control+a')
  const before = version()
  await page.keyboard.type('one ')
  await text.blur()
  await expect.poll(version).toBeGreaterThan(before)
  await expect.poll(async () => (await copies()).length).toBe(0)
  await copies({ ...copy, baseVersion: version() })
  let answer = () => {}
  const typed = new Promise<void>((resolve) => (answer = resolve))
  await page.route(
    (url) => url.pathname.endsWith('/write'),
    async (route) => {
      if (route.request().method() === 'POST') await typed
      await route.continue()
    },
    { times: 2 }
  )
  const opened = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/write'))
  await page.reload()
  await text.click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type('more ')
  answer()
  await opened
  await text.blur()
  await expect(saved).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(text).toHaveText('one more')
})
