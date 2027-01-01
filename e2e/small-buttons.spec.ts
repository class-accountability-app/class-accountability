import type { Page } from '@playwright/test'
import { addTask, asDatabaseOwner, button, expect, expectAccessible, expectNoSidewaysScroll, joinTeam, newClass, newTeam, taskRow, test } from './helpers'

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
        if (!hit || !(el.contains(hit) || (el.tagName === 'SPAN' && el.closest('button, summary')?.contains(hit)))) wrong.push(`${name}: a tap at ${y - box.top} misses`)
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
  // Three in the notices, the meeting, the 声かけ and Ken's card; on a phone
  // the one that opens the cards.
  expect(team.count).toBe(isMobile ? 7 : 6)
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
