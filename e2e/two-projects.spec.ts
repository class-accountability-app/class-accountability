import { addProject, asDatabaseOwner, button, expect, expectAccessible, expectNoSidewaysScroll, joinTeam, newClass, newTeam, test } from './helpers'

// A team with two projects at once: the pages follow the one a link came from,
// and the finished one stays within reach.
test('a meeting leads to its own project, and a finished project stays on the board', async ({ signUp, t }) => {
  const { classPath, joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui', 'Poster')
  const ken = await joinTeam(signUp, t, teamPath, 'Ken')
  const { page } = yui
  const main = page.getByRole('main')
  const project = `${classPath}/project`

  // With one project nothing names it twice.
  await page.goto(`${project}/checkin`)
  await expect(button(page, t('project.checkin.send'))).toBeVisible()
  await expect(main.getByText(t('project.ofProject', { title: 'Poster' }))).toHaveCount(0)

  // A meeting of the first one, tomorrow.
  const poster = asDatabaseOwner(yui, `select id from public.projects where created_by = (select id from auth.users where email = :'email');`)
  const meeting = asDatabaseOwner(
    yui,
    `set session_replication_role = replica;
     with poll as (
       insert into public.meeting_polls (project_id, title, duration_minutes, status, created_by, chosen_option_id)
       select id, 'Poster check', 30, 'confirmed', created_by, gen_random_uuid() from public.projects where id = '${poster}'
       returning id, chosen_option_id
     )
     insert into public.meeting_poll_options (id, poll_id, starts_at)
     select chosen_option_id, id, now() + interval '20 hours' from poll returning poll_id;`
  )
  const report = addProject(yui, 'Report')

  // The board shows the one due sooner. The meeting says which it is for, and
  // its links go there.
  await page.goto(project)
  await expect(page.getByRole('heading', { level: 1, name: 'Report' })).toBeVisible()

  // A notification or a calendar entry about Poster opens Poster (0078), and
  // the next one about Report opens Report.
  await ken.page.goto(`${project}/open/${poster}`)
  await ken.page.waitForURL(/\/project$/)
  await expect(ken.page.getByRole('heading', { level: 1, name: 'Poster' })).toBeVisible()
  await ken.page.goto(`${project}/open/${poster}?to=checkin`)
  await ken.page.waitForURL(/\/checkin$/)
  await expect(ken.page.getByText(t('project.ofProject', { title: 'Poster' }))).toBeVisible()
  await ken.page.goto(`${project}/open/${report}`)
  await expect(ken.page.getByRole('heading', { level: 1, name: 'Report' })).toBeVisible()
  // Nobody else's: an id that isn't ours just opens the board.
  await ken.page.goto(`${project}/open/${crypto.randomUUID()}?to=checkin`)
  await ken.page.waitForURL(/\/project$/)
  await expect(ken.page.getByRole('heading', { level: 1, name: 'Report' })).toBeVisible()

  await page.goto(`${project}/meetings`)
  await expect(main.getByText(t('project.ofProject', { title: 'Report' }))).toBeVisible()
  await expect(main.getByRole('link', { name: /Poster check/ })).toHaveCount(0)
  await page.goto(`${project}/meetings/${meeting}`)
  await expect(main.getByText(t('project.ofProject', { title: 'Poster' }))).toBeVisible()
  await expectAccessible(page, 'a meeting of the other project')
  await main.getByRole('link', { name: t('project.meeting.checkinFirst') }).click()
  await page.waitForURL(/\/checkin$/)
  await expect(main.getByText(t('project.ofProject', { title: 'Poster' }))).toBeVisible()
  await expectAccessible(page, 'the check-in of one of two projects')
  await expectNoSidewaysScroll(page)
  await button(page, t('project.checkin.send')).click()
  await page.waitForURL(/\/checkins$/)
  await expect(main.getByText(t('project.ofProject', { title: 'Poster' }))).toBeVisible()
  expect(
    asDatabaseOwner(yui, `select p.title from public.project_checkins c join public.projects p on p.id = c.project_id where c.user_id = (select id from auth.users where email = :'email');`)
  ).toBe('Poster')

  // The list of meetings, the same way, for Ken, whose board is on Report.
  await ken.page.goto(`${project}/meetings/${meeting}`)
  await ken.page.getByRole('main').getByRole('link', { name: t('project.back') }).click()
  await ken.page.waitForURL(/\/meetings$/)
  await expect(ken.page.getByRole('main').getByRole('link', { name: /Poster check/ })).toBeVisible()

  // Poster is finished while Report goes on: the board keeps the way to it,
  // and the link to its meeting leads there instead of to an error.
  await page.goto(project)
  await button(page, t('project.finish.button')).click()
  await button(page, t('project.finish.confirm')).click()
  const past = page.getByRole('region', { name: t('project.history.heading') })
  await expect(past.getByRole('link', { name: 'Poster' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'Report' })).toBeVisible()
  await expectAccessible(page, 'a board with a finished project')
  await expectNoSidewaysScroll(page)
  await ken.page.goto(`${project}/meetings/${meeting}`)
  await ken.page.waitForURL(new RegExp(`/project/history/${poster}$`))
  await expect(ken.page.getByRole('region', { name: t('wrapUp.meetings') }).getByText('Poster check')).toBeVisible()
  // So does a notification from before it was finished.
  await ken.page.goto(`${project}/open/${poster}`)
  await ken.page.waitForURL(new RegExp(`/project/history/${poster}$`))
  await past.getByRole('link', { name: 'Poster' }).click()
  await page.waitForURL(new RegExp(`/project/history/${poster}$`))
  await button(page, t('wrapUp.reopen')).click()
  await page.waitForURL(/\/project$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Poster' })).toBeVisible()
  await expect(past).toHaveCount(0)
})
