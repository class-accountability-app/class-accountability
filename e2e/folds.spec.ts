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

test('a semester of check-ins, entries and 声かけ: the newest first, the rest within reach', async ({ signUp, t, isMobile }) => {
  const { teacher, classPath, joinPath } = await newClass(signUp, t)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, 'Yui')
  await addTask(yui, t, { title: 'Slides', count: { unit: 'p', goal: 100 } })
  await joinTeam(signUp, t, teamPath, 'Ken')
  const { page } = yui
  const board = `${classPath}/project`
  // Forty days in, a check-in every four: ten rounds are over. Yui missed the
  // last one and the one before the fifth. Twelve 声かけ and seven entries.
  asDatabaseOwner(
    yui,
    `set session_replication_role = replica;
     create temp table me as select m.user_id, m.pairing_id, p.id as project_id, x.id as task_id,
         (select o.user_id from public.pairing_members o where o.pairing_id = m.pairing_id and o.user_id <> m.user_id) as mate,
         (now() at time zone 'Asia/Tokyo')::date - 40 as day
       from public.pairing_members m join public.projects p on p.pairing_id = m.pairing_id join public.project_tasks x on x.project_id = p.id
       where m.user_id = (select id from auth.users where email = :'email');
     update public.projects set start_date = me.day, checkin_from = me.day from me where id = me.project_id;
     update public.pairing_members x set joined_at = me.day::timestamptz from me where x.pairing_id = me.pairing_id;
     insert into public.project_checkins (project_id, user_id, round_start, note, snapshot, created_at)
       select project_id, user_id, day + 4 * g, 'Round ' || g, '[]', (day + 4 * g + 1)::timestamptz
       from me, generate_series(0, 8) g where g <> 4;
     insert into public.nudges (pairing_id, from_user_id, to_user_id, type, content, created_at)
       select pairing_id, mate, user_id, 'reaction', 'Message ' || g, now() - g * interval '2 days' from me, generate_series(1, 12) g;
     insert into public.task_progress (task_id, user_id, source, progress_value, logged_at)
       select task_id, user_id, 'manual', 10 + g, now() - g * interval '2 days' from me, generate_series(1, 7) g;`
  )

  // Back from this round to the very first, one at a time.
  await page.goto(`${board}/checkins`)
  const rounds = page.getByRole('navigation', { name: t('project.feed.rounds') })
  const links = rounds.getByRole('link')
  await page.getByRole('link', { name: t('project.feed.previous') }).click()
  await page.waitForURL(/round=/)
  await expect(page.getByText(/Round/)).toHaveCount(0)
  await expect(page.getByText(t('project.feed.sub', { shared: 0, total: 2 }))).toBeVisible()
  await links.first().click()
  await expect(page.getByText('Round 8', { exact: true })).toBeVisible()
  // That long ago nobody is asked any more, and the note stays as it was read.
  await expect(button(page, t('project.feed.noteEdit'))).toHaveCount(0)
  await expect(rounds.getByRole('link', { name: t('project.feed.current') })).toBeVisible()
  await expectAccessible(page, 'the check-ins of an older round')
  await expectNoSidewaysScroll(page)
  for (const n of [7, 6, 5, 3, 2, 1, 0]) {
    await links.first().click()
    await expect(page.getByText(`Round ${n}`, { exact: true })).toBeVisible()
  }
  await expect(links).toHaveCount(2)
  await rounds.getByRole('link', { name: t('project.feed.current') }).click()
  await page.waitForURL(/\/checkins$/)

  // A round from before anyone of today's team was there.
  asDatabaseOwner(
    yui,
    `update public.pairing_members set joined_at = now()
       where pairing_id = (select pairing_id from public.pairing_members where user_id = (select id from auth.users where email = :'email'));`
  )
  await page.getByRole('link', { name: t('project.feed.previous') }).click()
  await page.waitForURL(/round=/)
  await expect(page.getByText(t('project.feed.nobody'))).toBeVisible()

  // My entries on a task.
  await page.goto(board)
  await taskRow(page, 'Slides').getByRole('link', { name: t('project.editTask', { title: 'Slides' }) }).click()
  await page.waitForURL(/\/tasks\/[0-9a-f-]{36}$/)
  const entry = (total: string) => `+${t('project.valueCountNoGoal', { total, unit: 'p' })}`
  await expect(page.getByText(entry('15'), { exact: true })).toBeVisible()
  await expect(page.getByText(entry('16'), { exact: true })).toBeHidden()
  await page.getByText(t('taskEdit.entries.older', { count: 2 }), { exact: true }).click()
  const last = page.getByRole('listitem').filter({ hasText: entry('17') })
  await last.getByRole('button', { name: new RegExp(t('taskEdit.entries.delete')) }).click()
  await button(last, t('taskEdit.entries.deleteConfirm')).click()
  await expect(page.getByText(t('taskEdit.entries.deleted'))).toBeVisible()
  await expectAccessible(page, 'a task with older entries open')

  // 声かけ.
  await page.goto('/nudges')
  await expect(page.getByText('Message 10', { exact: true })).toBeVisible()
  await expect(page.getByText('Message 11', { exact: true })).toBeHidden()
  await page.getByText(t('nudgesPage.older', { count: 2 }), { exact: true }).click()
  await expect(page.getByText('Message 12', { exact: true })).toBeVisible()
  await expectAccessible(page, '声かけ with older ones open')

  // The teacher reads the same check-ins on the team's board.
  await teacher.page.reload()
  await teacher.page.getByRole('link', { name: t('teacher.openBoard') }).click()
  const shared = teacher.page.getByRole('region', { name: t('teacherBoard.checkins'), exact: true })
  await expect(shared.getByText('Round 2', { exact: true })).toBeVisible()
  await expect(shared.getByText('Round 1', { exact: true })).toBeHidden()
  await shared.getByText(t('teacherBoard.olderCheckins', { count: 2 }), { exact: true }).click()
  await expect(shared.getByText('Round 0', { exact: true })).toBeVisible()
  await expectAccessible(teacher.page, 'a team’s board with older check-ins open')
  if (isMobile) await expectNoSidewaysScroll(teacher.page)
})
