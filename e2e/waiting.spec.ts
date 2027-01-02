import type { Page } from '@playwright/test'
import { addTask, asDatabaseOwner, button, expect, expectAccessible, expectNoSidewaysScroll, joinTeam, letDeadlinePass, newClass, newTeam, taskRow, test, type Words } from './helpers'

// Home's card of what others wait for me to answer.
const waiting = (page: Page, t: Words) => page.getByRole('region', { name: t('home.waiting.heading') })

test('a request to join is answered on the board or on Home', async ({ signUp, t }) => {
  const { classPath, joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  const asks = async (name: string) => {
    const person = await signUp(name, { path: joinPath, invited: 'class' })
    await person.page.goto(classPath)
    await button(person.page, t('pods.requestToJoin')).click()
    await expect(person.page.getByText(t('pods.requested')).first()).toBeVisible()
    return person
  }
  const mio = await asks('Mio')
  const ren = await asks('Ren')
  const aoi = await asks('Aoi')
  const { page } = yui
  const line = (name: string) => page.getByText(t('pods.requestLine', { name }))
  const row = (name: string) => page.getByRole('listitem').filter({ has: line(name) })

  // Aoi started a team of their own meanwhile: nothing left to answer.
  await button(aoi.page, t('pods.createPod')).first().click()
  await expect(button(aoi.page, t('pods.leavePod'))).toBeVisible()
  await page.goto(classPath)
  await expect(button(page, t('pods.acceptRequest'))).toHaveCount(2)

  // On Home, one is turned down. The page goes on from its title.
  await page.goto('/')
  await expect(waiting(page, t).getByRole('listitem')).toHaveCount(2)
  await expect(line('Aoi')).toHaveCount(0)
  await expectAccessible(page, 'Home with requests to join')
  await expectNoSidewaysScroll(page)
  await button(row('Ren'), t('pods.decline')).click()
  await expect(line('Ren')).toHaveCount(0)
  await expect(page.locator('#home-title')).toBeFocused()

  // On the board, the other one gets in.
  await page.goto(`${classPath}/project`)
  await expect(page.getByRole('region', { name: t('pods.requestsHeading') }).getByRole('listitem')).toHaveCount(1)
  await expectAccessible(page, 'the board with a request to join')
  await button(row('Mio'), t('pods.acceptRequest')).click()
  await expect(page.getByRole('region', { name: t('pods.requestsHeading') })).toHaveCount(0)
  await expect(page.locator('#my-tasks-heading')).toBeFocused()
  await expect(page.getByText('Mio').first()).toBeAttached()
  await page.goto('/')
  await expect(page.getByText(t('home.teamMembers', { count: 2 }))).toBeVisible()
  await expect(waiting(page, t)).toHaveCount(0)
  await mio.page.goto(`${classPath}/project`)
  await expect(mio.page.getByRole('heading', { name: /Final presentation/ })).toBeVisible()
  await ren.page.goto(classPath)
  await expect(button(ren.page, t('pods.requestToJoin')).first()).toBeVisible()
})

test('Home with two classes: this semester’s project first, the other one a tap away', async ({ signUp, t }) => {
  const old = await newClass(signUp, t, 'Statistics 201')
  const now = await newClass(signUp, t, 'Marketing 101')
  const { student: yui } = await newTeam(signUp, t, old.joinPath, 'Yui', 'Last poster')
  letDeadlinePass(yui)
  const { student: ken } = await newTeam(signUp, t, now.joinPath, 'Ken', 'New survey')
  const { page } = yui

  // Yui joins the second class; Ken's team invites them. It is on Home, with
  // the old project still the only one.
  await page.goto(now.joinPath)
  await button(page, t('join.submit')).click()
  await page.waitForURL(new RegExp(`${now.classPath}`))
  await ken.page.goto(now.classPath)
  await ken.page.getByLabel(t('pods.inviteLabel')).selectOption({ label: 'Yui' })
  await button(ken.page, t('pods.invite')).click()
  await expect(ken.page.getByText(t('pods.noOneToInvite'))).toBeVisible()
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Last poster' })).toBeVisible()
  await expect(waiting(page, t).getByText(t('home.waiting.invitation', { className: 'Marketing 101' }))).toBeVisible()
  await expectAccessible(page, 'Home with an invitation')
  await waiting(page, t).getByRole('link', { name: t('home.waiting.seeInvitation') }).click()
  await page.waitForURL(/#invitations$/)
  await button(page, t('pods.acceptInvite')).click()
  await expect(page.getByRole('region', { name: t('pods.invitationsHeading') })).toHaveCount(0)
  await expect(button(page, t('pods.leavePod'))).toBeVisible()

  // In both teams now: the project that is going on comes first.
  await page.goto('/')
  await expect(waiting(page, t)).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'New survey' })).toBeVisible()
  const other = page.getByRole('navigation', { name: t('home.otherProjects') }).getByRole('link')
  await expect(other).toHaveCount(1)
  await expect(other).toContainText('Last poster')
  await expect(other).toContainText('Statistics 201')
  await expect(other).toContainText(t('project.overdue'))
  await expectAccessible(page, 'Home with a second project')
  await expectNoSidewaysScroll(page)
  await other.click()
  await page.waitForURL(`${old.classPath}/project`)
  await expect(page.getByRole('heading', { name: /Last poster/ })).toBeVisible()
})

test('invitations: one after the other, shown, and taken back', async ({ signUp, t }) => {
  const { classPath, joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  const mio = await signUp('Mio', { path: joinPath, invited: 'class' })
  const ren = await signUp('Ren', { path: joinPath, invited: 'class' })
  const { page } = yui
  await page.goto(classPath)

  // Nobody is chosen for you.
  const who = page.getByLabel(t('pods.inviteLabel'))
  await expect(who).toHaveValue('')
  await button(page, t('pods.invite')).click()
  await expect(page.getByText(t('errors.inviteeRequired'))).toBeVisible()
  for (const name of ['Mio', 'Ren']) {
    await who.selectOption({ label: name })
    await button(page, t('pods.invite')).click()
    await expect(page.getByText(t('pods.inviteSent', { name }))).toBeVisible()
    await expect(button(page, t('pods.takeBackInvite', { name }))).toBeVisible()
    if (name === 'Mio') await expect(who).toHaveValue('')
  }
  await expect(page.getByText(t('pods.noOneToInvite'))).toBeVisible()
  await expectAccessible(page, 'the class page with invitations sent')
  await expectNoSidewaysScroll(page)

  // Taken back: Mio has nothing to answer, and can be invited again.
  await button(page, t('pods.takeBackInvite', { name: 'Mio' })).click()
  await expect(button(page, t('pods.takeBackInvite', { name: 'Mio' }))).toHaveCount(0)
  await expect(page.locator('#pod-heading')).toBeFocused()
  await expect(who.locator('option', { hasText: 'Mio' })).toHaveCount(1)
  await mio.page.goto(classPath)
  await expect(button(mio.page, t('pods.acceptInvite'))).toHaveCount(0)

  // Mio asks to join, and takes that back too.
  await button(mio.page, t('pods.requestToJoin')).click()
  await button(mio.page, t('pods.takeBackRequest')).click()
  await expect(button(mio.page, t('pods.requestToJoin'))).toBeVisible()

  // Ren has said yes meanwhile: too late to take it back.
  await ren.page.goto(classPath)
  await button(ren.page, t('pods.acceptInvite')).click()
  await expect(button(ren.page, t('pods.leavePod'))).toBeVisible()
  await button(page, t('pods.takeBackInvite', { name: 'Ren' })).click()
  await expect(page.getByText(t('errors.invitationAnswered'))).toBeVisible()
})

test('a task of mine takes two lines of buttons on a phone, one on a computer', async ({ signUp, t, isMobile }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  await joinTeam(signUp, t, teamPath, 'Ken')
  const { page } = yui
  await addTask(yui, t, { title: 'Slides', count: { unit: '枚', goal: 10 } })
  asDatabaseOwner(
    yui,
    `update public.project_tasks set due = (now() at time zone 'Asia/Tokyo')::date + 3
     where owner_id = (select id from auth.users where email = :'email');`
  )
  // 360px is a narrow phone.
  if (isMobile) await page.setViewportSize({ width: 360, height: 740 })
  await page.reload()
  const row = taskRow(page, 'Slides')
  const middle = async (what: ReturnType<typeof button>) => {
    const box = (await what.boundingBox())!
    return box.y + box.height / 2
  }
  const log = await middle(button(row, t('project.log.open')))
  const file = await middle(row.getByRole('link', { name: t('google.makeOrLinkFile') }))
  const more = await middle(row.getByText(t('project.more'), { exact: true }))
  const edit = await middle(row.getByRole('link', { name: `${t('project.editTask')} Slides` }))
  expect(Math.abs(log - file)).toBeLessThan(3)
  expect(Math.abs(more - edit)).toBeLessThan(3)
  if (isMobile) expect(more - log).toBeGreaterThan(30)
  else expect(Math.abs(more - log)).toBeLessThan(3)
  // It was 299px tall on a phone.
  expect((await row.boundingBox())!.height).toBeLessThan(isMobile ? 215 : 165)

  // ＋記録 opens over the whole width, and the fold beside 編集.
  await button(row, t('project.log.open')).click()
  const form = row.getByRole('form', { name: t('project.log.heading', { title: 'Slides' }) })
  expect((await form.boundingBox())!.width).toBeGreaterThan((await row.boundingBox())!.width - 2)
  await row.getByText(t('project.more'), { exact: true }).click()
  await row.getByText(t('project.stuck.open'), { exact: true }).click()
  const field = row.getByLabel(t('project.stuck.label'))
  await expect(field).toBeVisible()
  if (isMobile) expect((await field.boundingBox())!.width, 'room to write').toBeGreaterThan(160)
  await expectNoSidewaysScroll(page)
  await expectAccessible(page, 'a task with everything open')
})

// Nothing of its words is cut off or outside the button.
async function expectWholeWords(what: ReturnType<typeof button>) {
  const { cut, inside } = await what.evaluate((el) => {
    const range = document.createRange()
    range.selectNodeContents(el)
    const [words, edge] = [range.getBoundingClientRect(), el.getBoundingClientRect()]
    return {
      cut: [el, ...el.querySelectorAll('*')].some((x) => x.clientWidth > 0 && x.scrollWidth > x.clientWidth + 1),
      inside: words.top >= edge.top && words.bottom <= edge.bottom && words.left >= edge.left && words.right <= edge.right,
    }
  })
  expect(cut).toBe(false)
  expect(inside).toBe(true)
}

test('long words on a button take a second line', async ({ signUp, t }) => {
  const { classPath, joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  const name = '佐々木アレクサンドリア美由紀子さくら'
  await joinTeam(signUp, t, teamPath, name)
  const { page } = yui
  await page.goto(`${classPath}/project/checkins`)
  const nudge = button(page, t('nudges.openTo', { name }))
  await expect(nudge).toBeVisible()
  await expectWholeWords(nudge)
  await expectNoSidewaysScroll(page)

  // A text that is counted by hand so far: the offer to write it in the app was
  // wider than a phone.
  await page.goto(`${classPath}/project`)
  await addTask(yui, t, { title: 'Script', characters: { goal: 2000 } })
  asDatabaseOwner(
    yui,
    `set session_replication_role = replica;
     update public.project_tasks set input_mode = 'manual' where owner_id = (select id from auth.users where email = :'email');`
  )
  for (const path of [`${classPath}/project`, '/']) {
    await page.goto(path)
    await expect(button(page, t('project.writeInApp'))).toBeVisible()
    await expectWholeWords(button(page, t('project.writeInApp')))
    await expectNoSidewaysScroll(page)
  }
})
