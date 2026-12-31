-- =============================================================================
-- dry71.sql — dry run of 0071 with its tests
-- =============================================================================
-- Paste this whole file into the Supabase dashboard's SQL editor and run it.
-- It is ONE transaction that ends in ROLLBACK: nothing is kept. Success is the
-- final row: result = 'dry run passed: 0071 with 3 tests'. A failure shows
-- 'FAIL: ...' instead.
-- Made from the migration and rls_limits, rls_class_project_list and
-- rls_project_lifecycle (without their own begin/rollback, comment lines left
-- out; each is rolled back to a savepoint). Regenerate it if any of those
-- files change.
-- =============================================================================
begin;
set local lock_timeout = '10s';
create or replace function private.limit_team_projects()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  perform 1 from public.pairings where id = new.pairing_id for no key update;
  if (select count(*) from public.projects
      where pairing_id = new.pairing_id and status = 'active' and class_project_id is null) >= 20 then
    raise exception 'a team has at most 20 projects of its own at once' using errcode = 'SP027';
  end if;
  return new;
end;
$$;
revoke execute on function private.limit_team_projects() from public, anon, authenticated;

create trigger projects_limit
  before insert on public.projects
  for each row when (new.class_project_id is null) execute function private.limit_team_projects();
savepoint one_test;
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

do $$
begin
  if exists (select 1 from private.daily_use where user_id = '00000000-0000-4000-8000-0000000070e5') then
    raise exception 'FAIL: rows made by the database itself must not be counted';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'private.daily_use'::regclass) then
    raise exception 'FAIL: private.daily_use needs RLS';
  end if;
end $$;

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

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000070b2","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.create_meeting_poll('00000000-0000-4000-8000-000000700001', 'B''s poll', 30, null,
    array[now() + interval '1 day', now() + interval '2 days']);
end $$;
reset role;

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
rollback to savepoint one_test;
savepoint one_test;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000029a1', 'rls-test-ka@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000029b2', 'rls-test-kb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000029e5', 'rls-test-ko@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000029f6', 'rls-test-kx@andrew.ac.jp', 'authenticated', 'authenticated');

insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000029c1a5', 'RLS test class K', 'Test', 'test',
   '00000000-0000-4000-8000-0000000029e5');

insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000029a1', '00000000-0000-4000-8000-00000029c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000029b2', '00000000-0000-4000-8000-00000029c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000029e5', '00000000-0000-4000-8000-00000029c1a5', 'organizer')
on conflict (user_id, class_id) do nothing;

reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000029a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.add_class_project('00000000-0000-4000-8000-00000029c1a5', 'X', null, 4, '[]');
  raise exception 'FAIL: a student must not add a class project';
exception when insufficient_privilege then null;
end $$;

reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000029e5","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  cp1 uuid;
begin
  cp1 := public.add_class_project(
    '00000000-0000-4000-8000-00000029c1a5', '最終発表', ((now() at time zone 'Asia/Tokyo')::date + 30), 4,
    '[{"title":"発表原稿","metric":"characters","target":3000,"days_before":10},
      {"title":"スライド","metric":"count","unit":"枚","target":12,"days_before":5},
      {"title":"bad: count without unit","metric":"count","target":3},
      {"title":"リハーサル","metric":"status","days_before":2}]'::jsonb);
  perform set_config('rls_test.cp1', cp1::text, true);
  begin
    insert into public.class_projects (class_id, title) values ('00000000-0000-4000-8000-00000029c1a5', 'Y');
    raise exception 'FAIL: a client must not write class_projects directly';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000029a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  pod uuid;
  pr  record;
  n   integer;
begin
  if not exists (select 1 from public.class_projects where class_id = '00000000-0000-4000-8000-00000029c1a5') then
    raise exception 'FAIL: a student of the class should read the class projects';
  end if;
  pod := public.create_pod('00000000-0000-4000-8000-00000029c1a5');
  select * into pr from public.projects where pairing_id = pod;
  if pr.id is null or pr.title <> '最終発表' or pr.deadline is null
     or pr.class_project_id is distinct from current_setting('rls_test.cp1')::uuid then
    raise exception 'FAIL: a new team should start with the class project, got %', pr;
  end if;
  select count(*) into n from public.project_tasks where project_id = pr.id;
  if n <> 3 then raise exception 'FAIL: expected 3 tasks (the bad one skipped), got %', n; end if;
  if exists (select 1 from public.project_tasks where project_id = pr.id and (owner_id is not null or due is null)) then
    raise exception 'FAIL: class tasks start with no owner and a due date';
  end if;
  perform set_config('rls_test.pod', pod::text, true);

  -- Only the database links a project to a class project.
  begin
    insert into public.projects (pairing_id, title, created_by, class_project_id)
    values (pod, 'forged link', '00000000-0000-4000-8000-0000000029a1', current_setting('rls_test.cp1')::uuid);
    raise exception 'FAIL: a student must not set class_project_id';
  exception when insufficient_privilege or unique_violation then null;
  end;
  begin
    update public.projects set class_project_id = null where id = pr.id;
    raise exception 'FAIL: a student must not change class_project_id';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.update_class_project(current_setting('rls_test.cp1')::uuid, 'hacked', null, 4, '[]');
    raise exception 'FAIL: a student must not edit a class project';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.delete_class_project(current_setting('rls_test.cp1')::uuid);
    raise exception 'FAIL: a student must not remove a class project';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000029e5","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  cp2 uuid;
begin
  cp2 := public.add_class_project('00000000-0000-4000-8000-00000029c1a5', '中間レポート', null, 7,
    '[{"title":"下書き","metric":"characters","target":2000}]'::jsonb);
  perform set_config('rls_test.cp2', cp2::text, true);
  perform public.update_class_project(current_setting('rls_test.cp1')::uuid, '最終発表（改）', null, 5, '[]');
  if (select count(*) from public.class_projects where class_id = '00000000-0000-4000-8000-00000029c1a5') <> 2 then
    raise exception 'FAIL: the class should list two projects';
  end if;
end $$;

reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000029a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  pod uuid := current_setting('rls_test.pod')::uuid;
  p2  record;
begin
  if (select count(*) from public.projects where pairing_id = pod and status = 'active') <> 2 then
    raise exception 'FAIL: the team should have both class projects active';
  end if;
  select * into p2 from public.projects
  where pairing_id = pod and class_project_id = current_setting('rls_test.cp2')::uuid;
  if p2.id is null or p2.created_by is not null or p2.checkin_every_days <> 7 then
    raise exception 'FAIL: the second class project should be the team''s, with no creator: %', p2;
  end if;
  if (select count(*) from public.project_tasks where project_id = p2.id) <> 1 then
    raise exception 'FAIL: the second project should have its one task';
  end if;
  if not exists (select 1 from public.projects where pairing_id = pod and title = '最終発表') then
    raise exception 'FAIL: editing a class project must not rename the team''s copy';
  end if;
  perform public.finish_project(p2.id);
end $$;

reset role;
insert into public.pairing_members (pairing_id, user_id)
values (current_setting('rls_test.pod')::uuid, '00000000-0000-4000-8000-0000000029b2');
do $$
begin
  if (select count(*) from public.projects where pairing_id = current_setting('rls_test.pod')::uuid) <> 2 then
    raise exception 'FAIL: a second member must not start the class projects again';
  end if;
end $$;

reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000029e5","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  r record;
  n integer;
begin
  select count(*) into n from public.class_team_summary('00000000-0000-4000-8000-00000029c1a5');
  if n <> 1 then raise exception 'FAIL: expected 1 summary row (one active project), got %', n; end if;
  select * into r from public.class_team_summary('00000000-0000-4000-8000-00000029c1a5');
  if r.team_no <> 1 or not r.has_project or r.project_title <> '最終発表' or r.task_count <> 3 then
    raise exception 'FAIL: the summary row should be the active class project: %', r;
  end if;

  perform public.delete_class_project(current_setting('rls_test.cp2')::uuid);
  for i in 1..9 loop
    perform public.add_class_project('00000000-0000-4000-8000-00000029c1a5', 'extra ' || i, null, 4, '[]');
  end loop;
  begin
    perform public.add_class_project('00000000-0000-4000-8000-00000029c1a5', 'one too many', null, 4, '[]');
    raise exception 'FAIL: an 11th class project must be refused';
  exception when sqlstate 'SP020' then null;
  end;
  select count(*) into n from public.class_team_summary('00000000-0000-4000-8000-00000029c1a5');
  if n <> 10 then raise exception 'FAIL: expected 10 summary rows (1 + 9 new projects), got %', n; end if;
end $$;

reset role;
do $$
begin
  if not exists (select 1 from public.projects
                 where pairing_id = current_setting('rls_test.pod')::uuid
                   and title = '中間レポート' and class_project_id is null and status = 'done') then
    raise exception 'FAIL: removing a class project must leave the team''s copy, unlinked';
  end if;
end $$;

reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000029f6","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.class_projects) then
    raise exception 'FAIL: someone outside the class must not read its class projects';
  end if;
  if exists (select 1 from public.class_team_summary('00000000-0000-4000-8000-00000029c1a5')) then
    raise exception 'FAIL: someone outside the class must get no summary';
  end if;
end $$;

reset role;
set local role anon;
do $$
begin
  perform 1 from public.class_projects;
  raise exception 'FAIL: anon must not read class_projects';
exception when insufficient_privilege then null;
end $$;

reset role;
rollback to savepoint one_test;
savepoint one_test;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000033a1', 'rls-test-la@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000033b2', 'rls-test-lb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000033c3', 'rls-test-lc@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000033e5', 'rls-test-lo@andrew.ac.jp', 'authenticated', 'authenticated');

insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000033c1a5', 'RLS test class K', 'Test', 'test',
   '00000000-0000-4000-8000-0000000033e5');

insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000033a1', '00000000-0000-4000-8000-00000033c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000033b2', '00000000-0000-4000-8000-00000033c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000033c3', '00000000-0000-4000-8000-00000033c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000033e5', '00000000-0000-4000-8000-00000033c1a5', 'organizer');

insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000033f1', '00000000-0000-4000-8000-00000033c1a5'),
  ('00000000-0000-4000-8000-0000000033f2', '00000000-0000-4000-8000-00000033c1a5');

insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000033f1', '00000000-0000-4000-8000-0000000033a1'),
  ('00000000-0000-4000-8000-0000000033f1', '00000000-0000-4000-8000-0000000033b2'),
  ('00000000-0000-4000-8000-0000000033f2', '00000000-0000-4000-8000-0000000033c3');

insert into public.projects (id, pairing_id, title, created_by) values
  ('00000000-0000-4000-8000-000000330001', '00000000-0000-4000-8000-0000000033f1', 'P1',
   '00000000-0000-4000-8000-0000000033a1');

insert into public.projects (id, pairing_id, title, created_by, start_date, checkin_every_days) values
  ('00000000-0000-4000-8000-000000330002', '00000000-0000-4000-8000-0000000033f2', 'R',
   '00000000-0000-4000-8000-0000000033c3', (now() at time zone 'Asia/Tokyo')::date - 3, 4);

insert into public.project_tasks (id, project_id, title, owner_id, metric, unit, target_amount, status) values
  ('00000000-0000-4000-8000-000000330101', '00000000-0000-4000-8000-000000330001', 'Slides',
   '00000000-0000-4000-8000-0000000033a1', 'count', 'slides', 10, 'doing');

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000033c3","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    perform public.finish_project('00000000-0000-4000-8000-000000330001');
    raise exception 'FAIL: a non-member must not finish another team''s project';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000033a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    update public.projects set status = 'done', finished_at = now()
    where id = '00000000-0000-4000-8000-000000330001';
    raise exception 'FAIL: a client must not change status directly';
  exception when insufficient_privilege then null;
  end;
end $$;

do $$
begin
  insert into public.task_progress (task_id, user_id, progress_value)
  values ('00000000-0000-4000-8000-000000330101', '00000000-0000-4000-8000-0000000033a1', 4);

  -- 0045: a team may run several projects at once.
  insert into public.projects (pairing_id, title, created_by)
  values ('00000000-0000-4000-8000-0000000033f1', 'P2 alongside', '00000000-0000-4000-8000-0000000033a1');
  if (select count(*) from public.projects
      where pairing_id = '00000000-0000-4000-8000-0000000033f1' and status = 'active') <> 2 then
    raise exception 'FAIL: a team should be able to have two active projects (0045)';
  end if;
  delete from public.projects
  where pairing_id = '00000000-0000-4000-8000-0000000033f1' and title = 'P2 alongside';

  perform public.finish_project('00000000-0000-4000-8000-000000330001');
  if not exists (select 1 from public.projects
                 where id = '00000000-0000-4000-8000-000000330001' and status = 'done' and finished_at is not null) then
    raise exception 'FAIL: finish_project should mark the project done';
  end if;
end $$;

do $$
declare
  n numeric;
begin
  begin
    insert into public.task_progress (task_id, user_id, progress_value)
    values ('00000000-0000-4000-8000-000000330101', '00000000-0000-4000-8000-0000000033a1', 1);
    raise exception 'FAIL: logging on a finished project must be refused';
  exception when sqlstate 'SP016' then null;
  end;
  begin
    update public.project_tasks set status = 'done' where id = '00000000-0000-4000-8000-000000330101';
    raise exception 'FAIL: editing a task of a finished project must be refused';
  exception when sqlstate 'SP016' then null;
  end;
  begin
    insert into public.project_tasks (project_id, title, metric)
    values ('00000000-0000-4000-8000-000000330001', 'late', 'status');
    raise exception 'FAIL: adding a task to a finished project must be refused';
  exception when sqlstate 'SP016' then null;
  end;
  begin
    perform public.submit_checkin('00000000-0000-4000-8000-000000330001', null);
    raise exception 'FAIL: checking in on a finished project must be refused';
  exception when sqlstate 'SP016' then null;
  end;
  begin
    perform public.create_meeting_poll('00000000-0000-4000-8000-000000330001', 'M', 30, null,
      array[now() + interval '2 days', now() + interval '3 days']);
    raise exception 'FAIL: a meeting poll on a finished project must be refused';
  exception when sqlstate 'SP016' then null;
  end;

  select total into n from public.project_task_totals('00000000-0000-4000-8000-000000330001')
  where task_id = '00000000-0000-4000-8000-000000330101';
  if n is distinct from 4 then raise exception 'FAIL: a finished project should keep its totals, got %', n; end if;

  insert into public.projects (pairing_id, title, created_by)
  values ('00000000-0000-4000-8000-0000000033f1', 'P2', '00000000-0000-4000-8000-0000000033a1');
end $$;

reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000033a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.leave_pod('00000000-0000-4000-8000-0000000033f1');
end $$;
reset role;
do $$
begin
  if exists (select 1 from public.project_tasks
             where id = '00000000-0000-4000-8000-000000330101' and owner_id is not null) then
    raise exception 'FAIL: leaving should unassign the leaver''s tasks, finished project or not';
  end if;
end $$;

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000033e5","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  r record;
begin
  select * into r from public.class_team_summary('00000000-0000-4000-8000-00000033c1a5') where team_no = 1;
  if not r.has_project or r.task_count <> 0 then
    raise exception 'FAIL: the summary should show the active project P2, not the finished P1: %', r;
  end if;
end $$;

reset role;
do $$
declare
  n integer;
begin
  n := private.queue_checkin_reminders();
  if not exists (select 1 from public.push_events
                 where user_id = '00000000-0000-4000-8000-0000000033c3' and kind = 'checkin_due'
                   and project_id = '00000000-0000-4000-8000-000000330002') then
    raise exception 'FAIL: C should get a check-in day reminder for R';
  end if;
  if exists (select 1 from public.push_events
             where kind = 'checkin_due' and project_id = '00000000-0000-4000-8000-000000330001') then
    raise exception 'FAIL: a finished project must not queue reminders';
  end if;
  -- Running it again queues nothing new.
  if private.queue_checkin_reminders() <> 0 then
    raise exception 'FAIL: the reminder must be queued once per round';
  end if;
  -- Only the test student's row: never the real reminders, even in a rollback.
  delete from public.push_events where kind = 'checkin_due'
    and user_id = '00000000-0000-4000-8000-0000000033c3';
end $$;

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000033c3","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.submit_checkin('00000000-0000-4000-8000-000000330002', null);
end $$;
reset role;
do $$
begin
  perform private.queue_checkin_reminders();
  if exists (select 1 from public.push_events where kind = 'checkin_due'
             and user_id = '00000000-0000-4000-8000-0000000033c3') then
    raise exception 'FAIL: no reminder for someone who already checked in this round';
  end if;
end $$;

set local role anon;
do $$
begin
  perform public.finish_project('00000000-0000-4000-8000-000000330002');
  raise exception 'FAIL: anon must not run finish_project';
exception when insufficient_privilege then null;
end $$;

reset role;
rollback to savepoint one_test;
select 'dry run passed: 0071 with 3 tests' as result;
rollback;
