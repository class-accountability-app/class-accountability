-- =============================================================================
-- rls_limits.sql — tests for 0070 (daily limits, 100 tasks, finished projects)
--                  and 0071 (20 projects of a team's own)
-- =============================================================================
-- ONE transaction that ends in ROLLBACK, like the other files here.
-- Success is the final row: result = 'all RLS tests passed'.
--
-- Cast (all @andrew.ac.jp):
--   A, B — class K, team F, projects P (active) and Q (finished below)
--   O    — a teacher, the organizer of K
-- =============================================================================

begin;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000070a1', 'rls-test-lia@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000070b2', 'rls-test-lib@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000070e5', 'rls-test-lio@andrew.ac.jp', 'authenticated', 'authenticated');
update public.profiles set can_create_classes = true where id = '00000000-0000-4000-8000-0000000070e5';

insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000070c1a5', 'RLS test class L', 'Test', 'test', '00000000-0000-4000-8000-0000000070e5');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000070a1', '00000000-0000-4000-8000-00000070c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000070b2', '00000000-0000-4000-8000-00000070c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000070e5', '00000000-0000-4000-8000-00000070c1a5', 'organizer')
on conflict (user_id, class_id) do nothing;
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000070f1', '00000000-0000-4000-8000-00000070c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000070f1', '00000000-0000-4000-8000-0000000070a1'),
  ('00000000-0000-4000-8000-0000000070f1', '00000000-0000-4000-8000-0000000070b2');
insert into public.projects (id, pairing_id, title) values
  ('00000000-0000-4000-8000-000000700001', '00000000-0000-4000-8000-0000000070f1', 'P'),
  ('00000000-0000-4000-8000-000000700002', '00000000-0000-4000-8000-0000000070f1', 'Q');
insert into public.project_tasks (id, project_id, title, owner_id, metric, unit) values
  ('00000000-0000-4000-8000-000000700101', '00000000-0000-4000-8000-000000700001', 'slides', '00000000-0000-4000-8000-0000000070a1', 'count', '枚'),
  ('00000000-0000-4000-8000-000000700102', '00000000-0000-4000-8000-000000700001', 'linked', '00000000-0000-4000-8000-0000000070a1', 'count', '枚'),
  ('00000000-0000-4000-8000-000000700103', '00000000-0000-4000-8000-000000700002', 'linked, in Q', '00000000-0000-4000-8000-0000000070a1', 'count', '枚');

-- The database's own work, like the rows above, uses nobody's allowance.
do $$
begin
  if exists (select 1 from private.daily_use where user_id = '00000000-0000-4000-8000-0000000070e5') then
    raise exception 'FAIL: rows made by the database itself must not be counted';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'private.daily_use'::regclass) then
    raise exception 'FAIL: private.daily_use needs RLS';
  end if;
end $$;

-- =============================================================================
-- As A: 5 polls, 200 entries, 100 tasks
-- =============================================================================
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000070a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  p constant uuid := '00000000-0000-4000-8000-000000700001';
  t constant uuid := '00000000-0000-4000-8000-000000700101';
  a constant uuid := '00000000-0000-4000-8000-0000000070a1';
  c constant uuid := '00000000-0000-4000-8000-000000700c01';
  starts timestamptz[] := array[now() + interval '1 day', now() + interval '2 days'];
  poll uuid;
begin
  -- A refused poll (one time only) doesn't use one up.
  begin
    perform public.create_meeting_poll(p, 'x', 30, null, starts[1:1]);
    raise exception 'FAIL: a poll needs two times';
  exception when sqlstate 'SP013' then null;
  end;
  for i in 1..5 loop
    poll := public.create_meeting_poll(p, 'poll ' || i, 30, null, starts);
    -- Calling one off doesn't give it back: its push has gone out.
    if i = 1 then perform public.cancel_meeting_poll(poll); end if;
  end loop;
  begin
    perform public.create_meeting_poll(p, 'poll 6', 30, null, starts);
    raise exception 'FAIL: a 6th poll in a day must be refused';
  exception when sqlstate 'SP025' then null;
  end;

  insert into public.task_progress (task_id, user_id, progress_value, client_id) values (t, a, 1, c);
  insert into public.task_progress (task_id, user_id, progress_value) select t, a, 1 from generate_series(2, 200);
  begin
    insert into public.task_progress (task_id, user_id, progress_value) values (t, a, 1);
    raise exception 'FAIL: a 201st entry in a day must be refused';
  exception when sqlstate 'SP025' then null;
  end;
  -- Deleting entries doesn't make room for more.
  delete from public.task_progress where task_id = t and client_id is null;
  begin
    insert into public.task_progress (task_id, user_id, progress_value) values (t, a, 1);
    raise exception 'FAIL: deleting entries must not reset the day';
  exception when sqlstate 'SP025' then null;
  end;
  -- A repeated save still reads as "already saved", not as the limit.
  begin
    insert into public.task_progress (task_id, user_id, progress_value, client_id) values (t, a, 1, c);
    raise exception 'FAIL: the same client_id must not be saved twice';
  exception when unique_violation then null;
  end;

  -- 2 tasks are there already.
  insert into public.project_tasks (project_id, title) select p, 'task ' || n from generate_series(3, 100) n;
  begin
    insert into public.project_tasks (project_id, title) values (p, 'task 101');
    raise exception 'FAIL: a 101st task must be refused';
  exception when sqlstate 'SP026' then null;
  end;
  delete from public.project_tasks where project_id = p and title = 'task 100';
  insert into public.project_tasks (project_id, title) values (p, 'task 100 again');

  begin
    perform 1 from private.daily_use;
    raise exception 'FAIL: nobody reads private.daily_use';
  exception when insufficient_privilege then null;
  end;
  begin
    perform private.use_one_today('poll', '00000000-0000-4000-8000-0000000070b2', null, 5);
    raise exception 'FAIL: nobody uses up a teammate''s allowance';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- As B: A's polls and entries don't count for B.
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000070b2","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.create_meeting_poll('00000000-0000-4000-8000-000000700001', 'B''s poll', 30, null,
    array[now() + interval '1 day', now() + interval '2 days']);
end $$;
reset role;

-- The next day A starts from zero, in the same row.
update private.daily_use set day = day - 1 where user_id = '00000000-0000-4000-8000-0000000070a1';
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000070a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.create_meeting_poll('00000000-0000-4000-8000-000000700001', 'tomorrow''s poll', 30, null,
    array[now() + interval '1 day', now() + interval '2 days']);
end $$;
reset role;
do $$
begin
  if (select used from private.daily_use where user_id = '00000000-0000-4000-8000-0000000070a1' and kind = 'poll') <> 1 then
    raise exception 'FAIL: a new day should count from 1';
  end if;
end $$;

-- =============================================================================
-- As O: 10 announcements for the class, 10 new classes
-- =============================================================================
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000070e5","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  k constant uuid := '00000000-0000-4000-8000-00000070c1a5';
  posted uuid;
begin
  for i in 1..10 loop
    posted := public.post_class_announcement(k, 'news ' || i);
    -- Posting, deleting and posting again counts every time.
    perform public.delete_class_announcement(posted);
  end loop;
  begin
    perform public.post_class_announcement(k, 'news 11');
    raise exception 'FAIL: an 11th announcement in a day must be refused';
  exception when sqlstate 'SP025' then null;
  end;

  insert into public.classes (name, university, term, created_by)
  select 'RLS test class L' || n, 'Test', 'test', '00000000-0000-4000-8000-0000000070e5' from generate_series(1, 10) n;
  begin
    insert into public.classes (name, university, term, created_by)
    values ('RLS test class L11', 'Test', 'test', '00000000-0000-4000-8000-0000000070e5');
    raise exception 'FAIL: an 11th class in a day must be refused';
  exception when sqlstate 'SP025' then null;
  end;
end $$;
reset role;

-- =============================================================================
-- 0071: 20 projects of the team's own at once; the teacher's are extra
-- =============================================================================
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000070b2","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  f constant uuid := '00000000-0000-4000-8000-0000000070f1';
  b constant uuid := '00000000-0000-4000-8000-0000000070b2';
begin
  -- P and Q are there already.
  insert into public.projects (pairing_id, title, created_by) select f, 'own ' || n, b from generate_series(3, 20) n;
  begin
    insert into public.projects (pairing_id, title, created_by) values (f, 'own 21', b);
    raise exception 'FAIL: a 21st project must be refused';
  exception when sqlstate 'SP027' then null;
  end;
  -- Finishing one makes room for one.
  perform public.finish_project((select id from public.projects where pairing_id = f and title = 'own 20'));
  insert into public.projects (pairing_id, title, created_by) values (f, 'own 21', b);
  begin
    insert into public.projects (pairing_id, title, created_by) values (f, 'own 22', b);
    raise exception 'FAIL: only one place was free';
  exception when sqlstate 'SP027' then null;
  end;
end $$;
reset role;

-- The teacher still gives this full team a project.
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000070e5","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.add_class_project('00000000-0000-4000-8000-00000070c1a5', 'from the teacher', null, 4, '[]'::jsonb);
end $$;
reset role;
do $$
begin
  if not exists (select 1 from public.projects
                 where pairing_id = '00000000-0000-4000-8000-0000000070f1' and title = 'from the teacher') then
    raise exception 'FAIL: a full team must still get the teacher''s project';
  end if;
end $$;

-- =============================================================================
-- Google counting: a finished project is neither read nor written
-- =============================================================================
select set_config('request.jwt.claims', '{}', true);
insert into public.task_sources (task_id, kind, file_id, label, linked_by) values
  ('00000000-0000-4000-8000-000000700102', 'slides', 'rls-test-file-0070p', 'Deck P', '00000000-0000-4000-8000-0000000070a1'),
  ('00000000-0000-4000-8000-000000700103', 'slides', 'rls-test-file-0070q', 'Deck Q', '00000000-0000-4000-8000-0000000070a1');

set local role service_role;
do $$
begin
  if public.record_synced_count('00000000-0000-4000-8000-000000700103', 7) is distinct from 7 then
    raise exception 'FAIL: an active project should be counted';
  end if;
end $$;
reset role;
update public.projects set status = 'done', finished_at = now() where id = '00000000-0000-4000-8000-000000700002';

set local role service_role;
do $$
declare
  p constant uuid := '00000000-0000-4000-8000-000000700001';
  q constant uuid := '00000000-0000-4000-8000-000000700002';
begin
  if not exists (select 1 from public.google_sources_to_sync(null) where task_id = '00000000-0000-4000-8000-000000700102')
     or exists (select 1 from public.google_sources_to_sync(null) where task_id = '00000000-0000-4000-8000-000000700103') then
    raise exception 'FAIL: the job should read the active project only';
  end if;
  if exists (select 1 from public.google_sources_to_sync(array[p, q]) where task_id = '00000000-0000-4000-8000-000000700103') then
    raise exception 'FAIL: a request must not read a finished project';
  end if;
  if public.record_synced_count('00000000-0000-4000-8000-000000700103', 777) is not null then
    raise exception 'FAIL: a finished project must not be counted';
  end if;
end $$;
reset role;
do $$
begin
  if (select sum(progress_value) from public.task_progress where task_id = '00000000-0000-4000-8000-000000700103') <> 7 then
    raise exception 'FAIL: a finished project''s total must not change';
  end if;
end $$;

-- A's only other linked project is finished too: nothing to ask for.
update public.projects set status = 'done', finished_at = now() where id = '00000000-0000-4000-8000-000000700001';
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000070a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if public.request_google_sync() then
    raise exception 'FAIL: a re-count was asked for finished projects';
  end if;
end $$;
reset role;

-- A deleted account or class takes its counts with it.
do $$
begin
  delete from auth.users where id = '00000000-0000-4000-8000-0000000070a1';
  if exists (select 1 from private.daily_use where user_id = '00000000-0000-4000-8000-0000000070a1') then
    raise exception 'FAIL: a deleted account left its counts behind';
  end if;
  delete from public.classes where id = '00000000-0000-4000-8000-00000070c1a5';
  if exists (select 1 from private.daily_use where class_id = '00000000-0000-4000-8000-00000070c1a5') then
    raise exception 'FAIL: a deleted class left its counts behind';
  end if;
end $$;

select 'all RLS tests passed' as result;
rollback;
