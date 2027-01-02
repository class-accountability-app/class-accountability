import { addTask, asDatabaseOwner, expect, joinTeam, newClass, newTeam, test } from './helpers'

// Names people really type without a space: a file name, a long English word, a
// row of letters. On the narrowest phone (320px, also what a computer shows at
// 400% zoom) they break; nothing pushes the page sideways (0078).
const long = (start: string, length: number) => start + 'abcdefghij'.repeat(12).slice(0, length - start.length)

test('long names without spaces fit the narrowest phone, on every page', async ({ signUp, t }) => {
  test.slow()
  const className = long('Class', 100)
  const { teacher, classPath, joinPath } = await newClass(signUp, t, className)
  const { student: yui, teamPath } = await newTeam(signUp, t, joinPath, long('Yui', 20), long('Project', 120))
  const ken = await joinTeam(signUp, t, teamPath, long('Ken', 20))
  const mio = await signUp(long('Mio', 20), { path: joinPath, invited: 'class' })
  await addTask(yui, t, { title: long('Slides', 100), count: { unit: long('p', 20), goal: 10 } })
  await addTask(yui, t, { title: long('Script', 100), characters: { goal: 100 } })
  const board = `${classPath}/project`

  const mine = asDatabaseOwner(yui, `select string_agg(id::text, ' ') from public.project_tasks where owner_id = (select id from auth.users where email = :'email');`).split(' ')
  const team = `select pm.pairing_id from public.pairing_members pm join auth.users u on u.id = pm.user_id where u.email = :'email'`
  // A meeting tomorrow, a second project, a link, a check-in, a stuck teammate and a team name.
  const meeting = asDatabaseOwner(
    yui,
    `set session_replication_role = replica;
     update public.pairings set name = '${long('Team', 30)}' where id = (${team});
     with today as (select (now() at time zone 'Asia/Tokyo')::date as day)
     insert into public.projects (pairing_id, title, created_by, start_date, checkin_from, deadline, status, finished_at)
     select pm.pairing_id, '${long('Other', 100)}', u.id, today.day - 9, today.day - 9, today.day + 50, s.status, case when s.status = 'done' then now() end
     from today, (values ('active'), ('done')) s(status), auth.users u join public.pairing_members pm on pm.user_id = u.id where u.email = :'email';
     with poll as (
       insert into public.meeting_polls (project_id, title, duration_minutes, status, created_by, chosen_option_id)
       select id, '${long('Meeting', 60)}', 30, 'confirmed', created_by, gen_random_uuid() from public.projects
       where pairing_id = (${team}) and title like 'Project%' returning id, chosen_option_id
     )
     insert into public.meeting_poll_options (id, poll_id, starts_at)
     select chosen_option_id, id, now() + interval '20 hours' from poll returning poll_id;`
  )
  asDatabaseOwner(
    yui,
    `set session_replication_role = replica;
     insert into public.project_links (project_id, title, url, added_by)
     select id, '${long('Link', 60)}', 'https://example.com/${long('x', 90)}', created_by from public.projects where id = (select project_id from public.project_tasks where id = '${mine[0]}');
     insert into public.project_checkins (project_id, user_id, round_start, snapshot, note)
     select id, created_by, checkin_from, '[]', '${long('Note', 120)}' from public.projects where id = (select project_id from public.project_tasks where id = '${mine[0]}');
     insert into public.class_announcements (class_id, body, created_by)
     select class_id, 'https://example.com/${long('y', 90)}', null from public.pairings where id = (${team});`
  )
  const project = asDatabaseOwner(yui, `select project_id from public.project_tasks where id = '${mine[0]}';`)
  const done = asDatabaseOwner(yui, `select id from public.projects where pairing_id = (${team}) and status = 'done';`)

  await Promise.all(
    [
      {
        person: yui,
        paths: [
          '/', '/classes', '/nudges', '/settings', classPath, board, `${board}/edit`, `${board}/checkin`, `${board}/checkins`,
          `${board}/meetings`, `${board}/meetings/new`, `${board}/meetings/${meeting}`, `${board}/tasks/new`, `${board}/history/${done}`,
          ...mine.map((id) => `${board}/tasks/${id}`),
          `${board}/tasks/${mine[0]}/link`,
        ],
      },
      { person: ken, paths: ['/', board, `${board}/checkins`] },
      { person: mio, paths: ['/', '/classes', classPath, board, teamPath] },
      { person: teacher, paths: ['/', '/classes', classPath, `${classPath}/teams/${project}`, `${classPath}/teams/${project}/report`] },
    ].map(async ({ person: { page }, paths }) => {
      await page.setViewportSize({ width: 320, height: 700 })
      for (const path of paths) {
        await test.step(path, async () => {
          await page.goto(path)
          await expect(page.getByRole('main')).toBeVisible()
          await expect(page.getByText(t('notFound.title'))).toHaveCount(0)
          // Nothing is wider than the box it is in, and so neither is the page,
          // with everything that folds open. (A round button may reach 10px into
          // its card's padding.)
          const tooWide = await page.evaluate(() => {
            for (const fold of document.querySelectorAll<HTMLDetailsElement>('main details')) fold.open = true
            return [document.documentElement, ...document.querySelectorAll<HTMLElement>('main *')]
              .filter((el) => el.clientWidth > 1 && el.scrollWidth > el.clientWidth + 10 && !el.matches('input, select, textarea') && !el.closest('.overflow-x-auto'))
              .map((el) => `${el.tagName} ${el.scrollWidth} > ${el.clientWidth}: ${(el.textContent ?? '').slice(0, 30)} .${String(el.className).slice(0, 60)}`)
          })
          expect.soft(tooWide, `${path} at 320px`).toEqual([])
          // ... and no name is squeezed into a column of single letters.
          const squeezed = await page.evaluate(() =>
            [...document.querySelectorAll<HTMLElement>('main *')]
              .filter((el) => el.childElementCount === 0 && (el.textContent ?? '').trim().length > 11 && el.clientWidth > 1 && el.clientWidth < 50)
              .map((el) => `${el.clientWidth}px: ${el.textContent}`)
          )
          expect.soft(squeezed, `${path} at 320px, squeezed`).toEqual([])
        })
      }
    })
  )
})
