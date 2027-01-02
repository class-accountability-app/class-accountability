import type { Page } from '@playwright/test'
import { addTask, asDatabaseOwner, button, expect, expectAccessible, expectNoSidewaysScroll, joinTeam, logIn, newClass, newTeam, taskRow, test } from './helpers'

// The small buttons look 36px tall. What can be tapped is 44px, and it is theirs
// alone: 3px above and below the edge still answer, whatever stands next to it.
// `within`: a pop-up is checked alone, because nothing behind it answers.
async function tapAreas(page: Page, within = 'main') {
  return page.evaluate((within) => {
    const wrong: string[] = []
    let count = 0
    for (const el of document.querySelectorAll<HTMLElement>(`${within} .btn-small`)) {
      if (!el.checkVisibility()) continue
      el.scrollIntoView({ block: 'center' })
      count++
      const box = el.getBoundingClientRect()
      const name = el.textContent!.trim()
      if (box.height < 36 || box.width < 44) wrong.push(`${name}: ${box.width} × ${box.height}`)
      for (const y of [box.top - 3, box.bottom + 3]) {
        const hit = document.elementFromPoint(box.left + box.width / 2, y)
        if (!hit || !(el.contains(hit) || (el.tagName === 'SPAN' && el.closest('button, summary')?.contains(hit)))) wrong.push(`${name}: a tap at ${y - box.top} misses`)
      }
    }
    return { count, wrong }
  }, within)
}

// The actions that still look like underlined words.
const underlined = (page: Page, within = 'main') =>
  page.evaluate((within) =>
    [...document.querySelectorAll<HTMLElement>(`${within} :is(a, button, summary)`)]
      .filter((el) => el.checkVisibility() && !el.closest('table'))
      .filter((el) => [el, ...el.querySelectorAll('*')].some((x) => getComputedStyle(x).textDecorationLine === 'underline'))
      .map((el) => el.textContent!.trim()),
    within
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
  // 声かけ on Ken's card is a speech bubble, as easy to tap as the rest.
  const bubble = button(page, t('nudges.openTo', { name: 'Ken' })).filter({ hasNotText: 'Ken' })
  await expect(bubble).toHaveText('')
  const size = (await bubble.boundingBox())!
  expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44)
  // A link inside a sentence stays a link. On a phone it is folded away.
  expect(await underlined(page)).toEqual(isMobile ? [] : [t('teamStatus.settings')])
  await expectAccessible(page, 'the board with its small buttons')
  await expectNoSidewaysScroll(page)

  await page.getByRole('link', { name: t('project.toClassPage'), exact: true }).click()
  await page.waitForURL(/\/classes\/[0-9a-f-]{36}$/)
})

test('the small actions on Home are buttons too', async ({ signUp, t, isMobile }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  const ken = await joinTeam(signUp, t, teamPath, 'Ken')
  const mio = await signUp('Mio', { path: joinPath, invited: 'class' })
  const me = `(select id from auth.users where email = :'email')`
  asDatabaseOwner(
    yui,
    `set session_replication_role = replica;
     with poll as (
       insert into public.meeting_polls (project_id, title, duration_minutes, status, created_by, chosen_option_id)
       select id, 'Midway check', 30, 'confirmed', created_by, gen_random_uuid() from public.projects where created_by = ${me}
       returning id, chosen_option_id
     )
     insert into public.meeting_poll_options (id, poll_id, starts_at) select chosen_option_id, id, now() + interval '3 days' from poll;`
  )
  asDatabaseOwner(
    ken,
    `set session_replication_role = replica;
     insert into public.nudges (pairing_id, from_user_id, to_user_id, type, content)
     select m.pairing_id, m.user_id, o.user_id, 'reaction', 'Nice' from public.pairing_members m
     join public.pairing_members o on o.pairing_id = m.pairing_id and o.user_id <> m.user_id where m.user_id = ${me};`
  )

  // With a team: the two notices, the team, the meeting and the 声かけ.
  const { page } = yui
  await page.goto('/')
  await expect(page.getByRole('region', { name: t('termsNotice.title') })).toBeVisible()
  await expect(page.getByRole('region', { name: t('teacherViewNotice.title') })).toBeVisible()
  await expect(page.getByRole('link', { name: t('project.meetingCard.open') })).toBeVisible()
  if (isMobile) {
    // The whole row opens the cards, and its arrow turns over.
    const row = page.locator('summary').filter({ hasText: t('teamStatus.showAll') })
    const arrow = row.locator('svg').last()
    await expect(arrow).toHaveCSS('scale', 'none')
    // The tests run with reduced motion, where nothing gives.
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    const open = row.locator('.btn-small')
    await row.hover({ position: { x: 20, y: 20 } })
    await page.mouse.down()
    await expect(open).toHaveCSS('scale', '0.94')
    await page.mouse.up()
    await expect(open).toHaveCSS('scale', 'none')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(row.getByText(t('teamStatus.hideAll'), { exact: true })).toBeVisible()
    await expect(arrow).toHaveCSS('scale', '1 -1')
  }
  const team = await tapAreas(page)
  expect(team.wrong).toEqual([])
  // Three in the notices, the meeting and the 声かけ; on a phone the one that
  // opens the cards. Ken's card has a speech bubble, and says 声をかける to a
  // screen reader.
  expect(team.count).toBe(isMobile ? 6 : 5)
  const card = page.getByRole('region', { name: t('teamStatus.heading') }).getByRole('button', { name: /Ken/ })
  await expect(card).toHaveAccessibleName(new RegExp(t('nudges.open')))
  if (!isMobile) {
    // The bubble lights up only while the cursor is on it, not on the card.
    const bubble = card.locator('.tap-icon')
    await bubble.hover()
    await expect(bubble).toHaveCSS('background-color', 'rgb(255, 255, 255)')
    await card.getByText('Ken', { exact: true }).hover()
    await expect(bubble).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  }
  expect(await underlined(page)).toEqual([t('teamStatus.settings')])
  await expectAccessible(page, 'Home with its small buttons')
  await expectNoSidewaysScroll(page)
  await page.getByRole('link', { name: t('home.seeNudges') }).click()
  await page.waitForURL(/\/nudges$/)

  // Without a team yet: the second way into one.
  await mio.page.goto('/')
  const ask = mio.page.getByRole('link', { name: t('nextStep.pod.other') })
  await expect(ask).toBeVisible()
  expect((await tapAreas(mio.page)).wrong).toEqual([])
  expect(await underlined(mio.page)).toEqual([])
  await ask.click()
  await mio.page.waitForURL(/\/classes\/[0-9a-f-]{36}#other-pods$/)
})

// Everything small on this page is easy to tap, and no action is underlined
// (`links`: those that stay, inside a sentence or as in the footer).
async function expectSmallButtons(page: Page, atLeast: number, { within = 'main', links = [] as string[] } = {}) {
  const { count, wrong } = await tapAreas(page, within)
  expect(wrong).toEqual([])
  expect(count).toBeGreaterThanOrEqual(atLeast)
  expect(await underlined(page, within)).toEqual(links)
}

test('the small actions on the project’s and the class’s other pages are buttons', async ({ signUp, t }) => {
  const { classPath, joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  await joinTeam(signUp, t, teamPath, 'Ken')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 100 } })
  const { page } = yui
  const board = `${classPath}/project`
  // Twelve days in, with more of everything than is shown at first.
  asDatabaseOwner(
    yui,
    `set session_replication_role = replica;
     create temp table me as select m.user_id, m.pairing_id, p.id as project_id, x.id as task_id,
         (select o.user_id from public.pairing_members o where o.pairing_id = m.pairing_id and o.user_id <> m.user_id) as mate,
         (now() at time zone 'Asia/Tokyo')::date - 12 as day
       from public.pairing_members m join public.projects p on p.pairing_id = m.pairing_id join public.project_tasks x on x.project_id = p.id
       where m.user_id = (select id from auth.users where email = :'email');
     update public.projects set start_date = me.day, checkin_from = me.day from me where id = me.project_id;
     insert into public.project_checkins (project_id, user_id, round_start, note, snapshot)
       select project_id, user_id, day + 4 * g, 'Round ' || g, '[]' from me, generate_series(0, 3) g;
     insert into public.nudges (pairing_id, from_user_id, to_user_id, type, content, created_at)
       select pairing_id, mate, user_id, 'reaction', 'Nice', now() - g * interval '1 day' from me, generate_series(1, 11) g;
     insert into public.task_progress (task_id, user_id, source, progress_value, logged_at)
       select task_id, user_id, 'manual', g, now() - g * interval '1 day' from me, generate_series(1, 6) g;
     with old as (
       insert into public.meeting_polls (project_id, title, duration_minutes, status, created_by, chosen_option_id)
       select project_id, 'Week ' || g, 30, 'confirmed', user_id, gen_random_uuid() from me, generate_series(1, 6) g
       returning id, chosen_option_id
     )
     insert into public.meeting_poll_options (id, poll_id, starts_at) select chosen_option_id, id, now() - interval '7 days' from old;`
  )

  // A task: five entries with two each, the older ones, and deleting it.
  await page.goto(board)
  await taskRow(page, 'Slides').getByRole('link', { name: t('project.editTask', { title: 'Slides' }) }).click()
  await page.waitForURL(/\/tasks\/[0-9a-f-]{36}$/)
  await expect(page.getByText(t('taskEdit.entries.older', { count: 1 }), { exact: true })).toBeVisible()
  await expectSmallButtons(page, 12)
  await expectAccessible(page, 'a task with its small buttons')
  await expectNoSidewaysScroll(page)
  await button(page, t('taskEdit.delete.open')).click()
  await expect(button(page, t('taskEdit.delete.confirm'))).toBeVisible()

  // The check-ins: my note, and the way back from an older round.
  await page.goto(`${board}/checkins`)
  await expect(button(page, t('project.feed.noteEdit'))).toBeVisible()
  await expectSmallButtons(page, 1)
  await page.getByRole('link', { name: t('project.feed.previous') }).click()
  await page.waitForURL(/round=/)
  const rounds = page.getByRole('navigation', { name: t('project.feed.rounds') })
  await rounds.getByRole('link').first().click()
  await expect(rounds.getByRole('link')).toHaveCount(3)
  await expectSmallButtons(page, 1)

  for (const [path, older] of [
    [`${board}/meetings`, t('project.meetings.older', { count: 1 })],
    ['/nudges', t('nudgesPage.older', { count: 1 })],
  ]) {
    await page.goto(path)
    await expect(page.getByText(older, { exact: true })).toBeVisible()
    await expectSmallButtons(page, 1)
  }

  await page.goto(`${board}/edit`)
  await expect(button(page, t('projectEdit.delete.open'))).toBeVisible()
  await expectSmallButtons(page, 1)

  // The class page: leaving the team or the class, and the QR code.
  await page.goto(classPath)
  await page.getByText(t('pods.showLinkQr'), { exact: true }).click()
  await expect(button(page, t('invite.savePng'))).toBeVisible()
  await expect(button(page, t('pods.leavePod'))).toBeVisible()
  await expect(button(page, t('leaveClass.open'))).toBeVisible()
  await expectSmallButtons(page, 3)
  await expectAccessible(page, 'the class page with its small buttons')
})

test('the small actions while writing, signing up and logging in are buttons', async ({ signUp, newBrowser, t }) => {
  const { joinPath } = await newClass(signUp, t)
  const { student: yui } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Script', characters: { goal: 100 } })
  await taskRow(yui.page, 'Script').getByRole('link', { name: t('project.keepWriting') }).click()
  await yui.page.waitForURL(/\/write$/)
  await yui.page.getByRole('textbox', { name: t('editor.label') }).click()
  await yui.page.keyboard.type('a few words')
  await yui.page.keyboard.press('Control+s')
  await expect(yui.page.getByText(t('editor.status.saved', { time: '|' }).split('|')[0]).first()).toBeVisible()
  await button(yui.page, t('editor.history.open')).click()
  await expect(yui.page.getByRole('dialog').getByRole('button', { name: t('editor.history.preview') }).first()).toBeVisible()
  await expectSmallButtons(yui.page, 2, { within: 'dialog[open]' })
  await button(yui.page.getByRole('dialog'), t('editor.history.close')).click()
  await yui.page.goto('/settings/delete-account')
  const back = yui.page.getByRole('link', { name: t('deleteAccount.back') })
  await expect(back).toHaveClass(/btn-small/)

  // First steps: deciding about a team later.
  const mio = await signUp('Mio', { path: joinPath, invited: 'class' })
  await mio.page.waitForURL(/\/start\/pod/)
  await expect(mio.page.getByRole('link', { name: t('firstRun.pod.later') })).toBeVisible()
  await expectSmallButtons(mio.page, 1)
  await expectAccessible(mio.page, 'the first step with a team')

  // Login: no code came, a minute later.
  const page = await newBrowser()
  await page.clock.install()
  await page.goto('/login')
  await page.getByLabel(t('login.emailLabel')).fill(`${crypto.randomUUID()}@example.com`)
  await button(page, t('login.submit')).click()
  await expect(page.getByLabel(t('login.codeLabel'))).toBeVisible()
  await page.clock.runFor(61_000)
  await expect(button(page, t('login.resend'))).toBeVisible()
  await expectSmallButtons(page, 2, { links: [t('publicFooter.privacy'), t('publicFooter.terms')] })
  await page.clock.resume()
  await expectAccessible(page, 'the login page a minute later')

  const first = await newBrowser()
  await first.goto('/login')
  await logIn(first, t, `${crypto.randomUUID()}@example.com`)
  await first.getByRole('link', { name: t('welcome.role.student.title') }).click()
  await expect(first.getByRole('link', { name: t('welcome.role.changeFromStudent') })).toBeVisible()
  await expectSmallButtons(first, 1)
})
