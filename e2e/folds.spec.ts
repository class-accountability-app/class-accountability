import {
  addTask,
  asDatabaseOwner,
  button,
  expect,
  expectAccessible,
  expectNoSidewaysScroll,
  finishedDaysAgo,
  joinTeam,
  newClass,
  newTeam,
  taskRow,
  test,
} from './helpers'

test('older announcements are folded, and a web address in one opens', async ({ signUp, t }) => {
  const { teacher, classPath, joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  // Alone, the next thing to do would be to invite someone.
  await joinTeam(signUp, t, teamPath, 'Ken')
  const { page } = teacher
  for (const text of ['First week', 'Second week', 'Third week', 'Fourth week', 'Slides: https://example.com/a?b=1. See you!']) {
    await page.getByLabel(t('organizer.announceLabel')).fill(text)
    await button(page, t('organizer.announceSend')).click()
    await expect(page.getByLabel(t('organizer.announceLabel'))).toHaveValue('')
    await expect(page.getByRole('listitem').filter({ hasText: text.split(' ')[0] }).first()).toBeAttached()
  }

  // The teacher: the newest three, then one line for the rest.
  const older = page.getByText(t('organizer.olderAnnouncements', { count: 2 }), { exact: true })
  await expect(page.getByText('Third week')).toBeVisible()
  await expect(page.getByText('Second week')).toBeHidden()
  await older.click()
  await expect(page.getByText('First week')).toBeVisible()
  await expect(page.getByRole('link', { name: 'https://example.com/a?b=1' })).toBeVisible()
  await expectAccessible(page, 'a teacher’s class page with older announcements open')

  // A student: the newest one, on the board and on the class page.
  for (const path of [`${classPath}/project`, classPath]) {
    await yui.page.goto(path)
    const news = yui.page.getByRole('region', { name: t('organizer.fromTeacher') })
    const link = news.getByRole('link', { name: 'https://example.com/a?b=1', exact: true })
    await expect(link).toHaveAttribute('href', 'https://example.com/a?b=1')
    await expect(link).toHaveAttribute('rel', /noopener/)
    await expect(news.getByText('Fourth week')).toBeHidden()
    await news.getByText(t('organizer.olderAnnouncements', { count: 2 })).click()
    await expect(news.getByText('Fourth week')).toBeVisible()
    await expectAccessible(yui.page, `${path === classPath ? 'the class page' : 'the board'} with older announcements open`)
    await expectNoSidewaysScroll(yui.page)
  }

  // On the class page one button leads to the board, not two.
  await expect(yui.page.getByRole('main').getByRole('link', { name: t('nextStep.openProject.action'), exact: true })).toHaveCount(1)
  await expect(yui.page.getByRole('link', { name: t('pods.openTeamBoard') })).toHaveCount(0)
})

test('tasks finished before today and older 声かけ are folded on the board', async ({ signUp, t }) => {
  const { classPath, joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  for (const title of ['Topic', 'Survey', 'Slides']) await addTask(yui, t, { title, count: { unit: 'p', goal: 10 } })
  const ken = await joinTeam(signUp, t, teamPath, 'Ken')
  const { page } = yui
  finishedDaysAgo(yui, 'Topic', 3)
  await page.goto(`${classPath}/project`)

  const fold = page.getByText(t('project.finishedTasks', { count: 1 }), { exact: true })
  await expect(fold).toBeVisible()
  await expect(taskRow(page, 'Topic')).toBeHidden()
  // One finished today stays where it is.
  await taskRow(page, 'Survey').getByRole('button', { name: t('project.markDone', { title: 'Survey' }) }).click()
  await expect(taskRow(page, 'Survey').getByRole('combobox')).toHaveValue('done')
  await page.reload()
  await expect(taskRow(page, 'Survey')).toBeVisible()
  // A folded one can still be taken back, and is then among the open ones.
  await fold.click()
  await expectAccessible(page, 'the board with finished tasks open')
  await taskRow(page, 'Topic').getByRole('combobox').selectOption('doing')
  await expect(fold).toHaveCount(0)
  await expect(taskRow(page, 'Topic')).toBeVisible()

  asDatabaseOwner(
    ken,
    `set session_replication_role = replica;
     insert into public.nudges (pairing_id, from_user_id, to_user_id, type, content, created_at)
     select m.pairing_id, m.user_id, o.user_id, 'reaction', 'Message ' || g, now() - g * interval '1 day'
     from public.pairing_members m join public.pairing_members o on o.pairing_id = m.pairing_id and o.user_id <> m.user_id,
       generate_series(1, 5) g
     where m.user_id = (select id from auth.users where email = :'email');`
  )
  await page.reload()
  const nudges = page.getByRole('region', { name: t('nudges.heading'), exact: true })
  await expect(nudges.getByText('Message 3')).toBeVisible()
  await expect(nudges.getByText('Message 4')).toBeHidden()
  await nudges.getByText(t('nudges.older', { count: 2 })).click()
  await expect(nudges.getByText('Message 5')).toBeVisible()
  await expectAccessible(page, 'the board with older 声かけ open')
  await expectNoSidewaysScroll(page)
})
