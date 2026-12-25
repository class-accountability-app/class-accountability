-- =============================================================================
-- dry66.sql — dry run of 0066 with tests
-- =============================================================================
-- Paste this whole file into the Supabase dashboard's SQL editor and run it.
-- It is ONE transaction that ends in ROLLBACK: nothing is kept. Success is the
-- final row: result = 'dry run passed: 0066 with 4 tests'. A failure
-- shows 'FAIL: ...' instead.
-- Made from the migration, rls_fix_checkin_note, rls_group_projects,
-- rls_teacher_board and rls_db_hardening (each without its own begin/rollback,
-- comment lines left out, each rolled back to a savepoint).
-- Regenerate it if any of those files change.
-- =============================================================================
begin;
set local lock_timeout = '10s';
create or replace function public.update_checkin_note(p_checkin uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me    uuid := auth.uid();
  mine  public.project_checkins;
  proj  public.projects;
  clean text := nullif(btrim(p_note), '');
begin
  select * into mine from public.project_checkins c where c.id = p_checkin and c.user_id = me;
  if not found or not public.is_project_member(mine.project_id) then
    raise exception 'not your check-in' using errcode = '42501';
  end if;
  select * into proj from public.projects p where p.id = mine.project_id;
  if proj.status = 'done' then
    raise exception 'the project is finished' using errcode = 'SP016';
  end if;
  if mine.round_start < public.checkin_round_start(proj.start_date, proj.checkin_every_days, public.tokyo_today())
                        - proj.checkin_every_days then
    raise exception 'this check-in is too old to change' using errcode = '42501';
  end if;
  if char_length(clean) > 280 then
    raise exception 'note too long' using errcode = '23514';
  end if;
  update public.project_checkins c set note = clean where c.id = mine.id;
end;
$$;
revoke execute on function public.update_checkin_note(uuid, text) from public, anon;
grant execute on function public.update_checkin_note(uuid, text) to authenticated;
savepoint t;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000066a1', 'rls-test-fa@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000066b2', 'rls-test-fb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000066e5', 'rls-test-ft@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000066f7', 'rls-test-fx@andrew.ac.jp', 'authenticated', 'authenticated');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000066c001', 'RLS class C', 'U', 'T', '00000000-0000-4000-8000-0000000066e5');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000066e5', '00000000-0000-4000-8000-00000066c001', 'organizer'),
  ('00000000-0000-4000-8000-0000000066a1', '00000000-0000-4000-8000-00000066c001', 'student'),
  ('00000000-0000-4000-8000-0000000066b2', '00000000-0000-4000-8000-00000066c001', 'student'),
  ('00000000-0000-4000-8000-0000000066f7', '00000000-0000-4000-8000-00000066c001', 'student')
on conflict (user_id, class_id) do nothing;
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-000000660f01', '00000000-0000-4000-8000-00000066c001');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-000000660f01', '00000000-0000-4000-8000-0000000066a1'),
  ('00000000-0000-4000-8000-000000660f01', '00000000-0000-4000-8000-0000000066b2');
insert into public.projects (id, pairing_id, title, created_by, start_date, checkin_every_days) values
  ('00000000-0000-4000-8000-000000660001', '00000000-0000-4000-8000-000000660f01', 'P',
   '00000000-0000-4000-8000-0000000066a1', public.tokyo_today() - 20, 4);
insert into public.project_checkins (id, project_id, user_id, round_start, note, snapshot, created_at) values
  ('00000000-0000-4000-8000-000000660c01', '00000000-0000-4000-8000-000000660001', '00000000-0000-4000-8000-0000000066a1', public.tokyo_today(),     'typo',     '[{"title":"S"}]', now() - interval '1 minute'),
  ('00000000-0000-4000-8000-000000660c02', '00000000-0000-4000-8000-000000660001', '00000000-0000-4000-8000-0000000066a1', public.tokyo_today() - 4, 'previous', '[]', now() - interval '4 days'),
  ('00000000-0000-4000-8000-000000660c03', '00000000-0000-4000-8000-000000660001', '00000000-0000-4000-8000-0000000066a1', public.tokyo_today() - 8, 'old',      '[]', now() - interval '8 days'),
  ('00000000-0000-4000-8000-000000660c04', '00000000-0000-4000-8000-000000660001', '00000000-0000-4000-8000-0000000066b2', public.tokyo_today(),     'from B',   '[]', now());
create function pg_temp.refused(checkin uuid, who text) returns void language plpgsql as $$
begin
  perform public.update_checkin_note(checkin, 'changed');
  raise exception 'FAIL: % changed a note', who;
exception when insufficient_privilege then null;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000066a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  c1 constant uuid := '00000000-0000-4000-8000-000000660c01';
  c2 constant uuid := '00000000-0000-4000-8000-000000660c02';
begin
  perform public.update_checkin_note(c1, '  fixed  ');
  if not exists (select 1 from public.project_checkins where id = c1 and note = 'fixed'
                   and snapshot = '[{"title":"S"}]' and round_start = public.tokyo_today()
                   and created_at = now() - interval '1 minute') then
    raise exception 'FAIL: only the note should change, trimmed';
  end if;
  perform public.update_checkin_note(c2, '   ');
  if (select note from public.project_checkins where id = c2) is not null then
    raise exception 'FAIL: an empty note should clear it';
  end if;
  perform public.update_checkin_note(c2, 'added later');
  if (select note from public.project_checkins where id = c2) is distinct from 'added later' then
    raise exception 'FAIL: a note can be added to the previous round';
  end if;
  begin
    perform public.update_checkin_note(c1, repeat('x', 281));
    raise exception 'FAIL: a 281-character note was saved';
  exception when check_violation then null;
  end;
  begin
    update public.project_checkins set note = 'direct', snapshot = '[]' where id = c1;
    raise exception 'FAIL: A updated a check-in directly';
  exception when insufficient_privilege then null;
  end;
end $$;
select pg_temp.refused('00000000-0000-4000-8000-000000660c03', 'A, two rounds late,');
select pg_temp.refused('00000000-0000-4000-8000-000000660c04', 'A, on B''s check-in,');
select pg_temp.refused('00000000-0000-4000-8000-0000006600ff', 'A, on no check-in,');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000066b2","role":"authenticated"}', true);
select pg_temp.refused('00000000-0000-4000-8000-000000660c01', 'a teammate');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000066f7","role":"authenticated"}', true);
select pg_temp.refused('00000000-0000-4000-8000-000000660c01', 'a classmate');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000066e5","role":"authenticated"}', true);
select pg_temp.refused('00000000-0000-4000-8000-000000660c01', 'the organizer');
reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;
select pg_temp.refused('00000000-0000-4000-8000-000000660c01', 'anon');
reset role;
update public.projects set status = 'done', finished_at = now() where id = '00000000-0000-4000-8000-000000660001';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000066a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.update_checkin_note('00000000-0000-4000-8000-000000660c01', 'after the end');
  raise exception 'FAIL: a note in a finished project changed';
exception when sqlstate 'SP016' then null;
end $$;
reset role;
update public.projects set status = 'active', finished_at = null where id = '00000000-0000-4000-8000-000000660001';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000066a1","role":"authenticated"}', true);
set local role authenticated;
select public.leave_pod('00000000-0000-4000-8000-000000660f01');
select pg_temp.refused('00000000-0000-4000-8000-000000660c01', 'A, after leaving,');
reset role;
do $$
begin
  if (select string_agg(note, '|' order by id) from public.project_checkins
      where project_id = '00000000-0000-4000-8000-000000660001') <> 'fixed|added later|old|from B' then
    raise exception 'FAIL: a refused change left a trace';
  end if;
end $$;
reset role;
rollback to savepoint t;
savepoint t;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000022a1', 'rls-test-ga@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000022b2', 'rls-test-gb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000022c3', 'rls-test-gc@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000022d4', 'rls-test-gd@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000022e5', 'rls-test-go@andrew.ac.jp', 'authenticated', 'authenticated');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000022c1a5', 'RLS test class K', 'Test', 'test',
   '00000000-0000-4000-8000-0000000022e5');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000022a1', '00000000-0000-4000-8000-00000022c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000022b2', '00000000-0000-4000-8000-00000022c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000022c3', '00000000-0000-4000-8000-00000022c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000022d4', '00000000-0000-4000-8000-00000022c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000022e5', '00000000-0000-4000-8000-00000022c1a5', 'organizer');
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000022f1', '00000000-0000-4000-8000-00000022c1a5'),
  ('00000000-0000-4000-8000-0000000022f2', '00000000-0000-4000-8000-00000022c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000022f1', '00000000-0000-4000-8000-0000000022a1'),
  ('00000000-0000-4000-8000-0000000022f1', '00000000-0000-4000-8000-0000000022b2'),
  ('00000000-0000-4000-8000-0000000022f2', '00000000-0000-4000-8000-0000000022d4');
do $$
begin
  if public.checkin_round_start('2026-10-01', 4, '2026-10-01') <> '2026-10-01'
     or public.checkin_round_start('2026-10-01', 4, '2026-10-04') <> '2026-10-01'
     or public.checkin_round_start('2026-10-01', 4, '2026-10-05') <> '2026-10-05'
     or public.checkin_round_start('2026-10-01', 4, '2026-10-12') <> '2026-10-09'
     or public.checkin_round_start('2026-10-01', 4, '2026-09-20') <> '2026-10-01' then
    raise exception 'FAIL: checkin_round_start gives the wrong round';
  end if;
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000022a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  a    constant uuid := '00000000-0000-4000-8000-0000000022a1';
  b    constant uuid := '00000000-0000-4000-8000-0000000022b2';
  c    constant uuid := '00000000-0000-4000-8000-0000000022c3';
  f1   constant uuid := '00000000-0000-4000-8000-0000000022f1';
  f2   constant uuid := '00000000-0000-4000-8000-0000000022f2';
  p    constant uuid := '00000000-0000-4000-8000-000000220001';
  t1   constant uuid := '00000000-0000-4000-8000-000000220101';
  t2   constant uuid := '00000000-0000-4000-8000-000000220102';
  t3   constant uuid := '00000000-0000-4000-8000-000000220103';
  l1   constant uuid := '00000000-0000-4000-8000-000000220201';
  l2   constant uuid := '00000000-0000-4000-8000-000000220202';
  ck   uuid;
  n    integer;
begin
  begin
    insert into public.projects (pairing_id, title, created_by) values (f2, 'not my pod', a);
    raise exception 'FAIL: A started a project in a pod A is not in';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.projects (pairing_id, title, created_by) values (f1, 'forged', b);
    raise exception 'FAIL: A started a project in B''s name';
  exception when insufficient_privilege then null;
  end;
  insert into public.projects (id, pairing_id, title, created_by) values (p, f1, 'Group talk', a);
  insert into public.projects (pairing_id, title, created_by) values (f1, 'second', a);
  delete from public.projects where pairing_id = f1 and title = 'second';
  if (select count(*) from public.projects where pairing_id = f1) <> 1 then
    raise exception 'FAIL: the creator should be able to add and delete a second project';
  end if;
  begin
    update public.projects set start_date = start_date + 1 where id = p;
    raise exception 'FAIL: a project''s start date changed';
  exception when insufficient_privilege then null;
  end;
  insert into public.project_tasks (id, project_id, title, owner_id, metric, target_amount) values
    (t1, p, 'Script', a, 'characters', 2400);
  insert into public.project_tasks (id, project_id, title, owner_id, metric, unit, target_amount) values
    (t2, p, 'Slides', b, 'count', 'slides', 10);
  insert into public.project_tasks (id, project_id, title) values (t3, p, 'Collect data');
  begin
    insert into public.project_tasks (project_id, title, owner_id) values (p, 'bad owner', c);
    raise exception 'FAIL: a task was given to someone outside the pod';
  exception when sqlstate 'SP009' then null;
  end;
  begin
    insert into public.project_tasks (project_id, title, metric) values (p, 'no unit', 'count');
    raise exception 'FAIL: a count task without a unit was saved';
  exception when check_violation then null;
  end;
  begin
    insert into public.project_tasks (project_id, title, metric, target_amount) values (p, 'status with goal', 'status', 5);
    raise exception 'FAIL: a status task with a goal was saved';
  exception when check_violation then null;
  end;
  update public.project_tasks set status = 'doing' where id = t2;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: A could not update a teammate''s task status'; end if;
  insert into public.task_progress (id, task_id, user_id, progress_value, client_id, logged_at)
  values (l1, t1, a, 300, '00000000-0000-4000-8000-000000220301', '2000-01-01 00:00:00+00');
  if (select logged_at from public.task_progress where id = l1) < '2020-01-01' then
    raise exception 'FAIL: a student''s log kept a client-supplied time';
  end if;
  begin
    insert into public.task_progress (task_id, user_id, progress_value, client_id)
    values (t1, a, 5, '00000000-0000-4000-8000-000000220301');
    raise exception 'FAIL: the same client_id was saved twice';
  exception when unique_violation then null;
  end;
  begin
    insert into public.task_progress (task_id, user_id, progress_value) values (t2, a, 1);
    raise exception 'FAIL: A logged on B''s task';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.task_progress (task_id, user_id, progress_value) values (t3, a, 1);
    raise exception 'FAIL: A logged on a task nobody owns';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.task_progress (task_id, user_id, progress_value) values (t1, b, 1);
    raise exception 'FAIL: A logged in B''s name';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.task_progress (task_id, user_id, progress_value, source) values (t1, a, 1, 'document');
    raise exception 'FAIL: A wrote a document-source log';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.task_progress (task_id, user_id, progress_value) values (t1, a, 0);
    raise exception 'FAIL: a log with amount 0 was saved';
  exception when check_violation then null;
  end;
  begin
    insert into public.task_progress (task_id, user_id, progress_value) values (t1, a, -10);
    raise exception 'FAIL: a negative manual log was saved';
  exception when check_violation then null;
  end;
  update public.task_progress set progress_value = 320, note = 'edited' where id = l1;
  begin
    update public.task_progress set progress_value = 0 where id = l1;
    raise exception 'FAIL: A set their log''s amount to 0';
  exception when check_violation then null;
  end;
  begin
    update public.task_progress set logged_at = '2020-01-01 00:00:00+00' where id = l1;
    raise exception 'FAIL: A backdated their log';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.task_progress set user_id = b where id = l1;
    raise exception 'FAIL: A gave their log to B';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.task_progress set client_id = gen_random_uuid() where id = l1;
    raise exception 'FAIL: A changed a log''s client_id';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.task_progress set source = 'google_docs' where id = l1;
    raise exception 'FAIL: A passed a manual log off as counted by Google';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.task_progress set task_id = t2 where id = l1;
    raise exception 'FAIL: a log moved to another task';
  exception when insufficient_privilege then null;
  end;
  insert into public.task_progress (id, task_id, user_id, progress_value) values (l2, t1, a, 10);
  delete from public.task_progress where id = l2;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: A could not delete their own log'; end if;
  begin
    insert into public.project_checkins (project_id, user_id, round_start, snapshot)
    values (p, a, current_date, '[]');
    raise exception 'FAIL: A inserted a check-in directly';
  exception when insufficient_privilege then null;
  end;
  ck := public.submit_checkin(p, '  on track  ');
  if ck is null then raise exception 'FAIL: submit_checkin returned nothing'; end if;
  begin
    perform public.submit_checkin(p, 'again');
    raise exception 'FAIL: A checked in twice in one round';
  exception when sqlstate 'SP008' then null;
  end;
  select count(*) into n from public.project_checkins
   where id = ck and note = 'on track'
     and jsonb_array_length(snapshot) = 1
     and snapshot->0->>'title' = 'Script'
     and (snapshot->0->>'total')::numeric = 320;
  if n <> 1 then raise exception 'FAIL: A''s snapshot is not their own tasks with the right total'; end if;
  begin
    update public.project_checkins set note = 'edited' where id = ck;
    raise exception 'FAIL: A edited a check-in';
  exception when insufficient_privilege then null;
  end;
  select count(*) into n from public.project_tasks where project_id = p;
  if n <> 3 then raise exception 'FAIL: A should see 3 tasks, saw %', n; end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000022b2","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  p    constant uuid := '00000000-0000-4000-8000-000000220001';
  t1   constant uuid := '00000000-0000-4000-8000-000000220101';
  t2   constant uuid := '00000000-0000-4000-8000-000000220102';
  l1   constant uuid := '00000000-0000-4000-8000-000000220201';
  lb   constant uuid := '00000000-0000-4000-8000-000000220203';
  b    constant uuid := '00000000-0000-4000-8000-0000000022b2';
  n    integer;
begin
  if (select count(*) from public.projects where id = p) <> 1 then
    raise exception 'FAIL: B cannot see their pod''s project';
  end if;
  if (select count(*) from public.project_tasks where project_id = p) <> 3 then
    raise exception 'FAIL: B cannot see all the tasks';
  end if;
  if (select count(*) from public.task_progress where task_id = t1) <> 0 then
    raise exception 'FAIL: B can read A''s progress entries';
  end if;
  update public.task_progress set progress_value = 1 where id = l1;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: B edited A''s log'; end if;
  delete from public.task_progress where id = l1;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: B deleted A''s log'; end if;
  if (select count(*) from public.project_checkins where project_id = p) <> 1 then
    raise exception 'FAIL: B cannot read A''s check-in';
  end if;
  delete from public.projects where id = p;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: B deleted A''s project'; end if;
  insert into public.task_progress (id, task_id, user_id, progress_value, client_id)
  values (lb, t2, b, 4, '00000000-0000-4000-8000-000000220301');
  begin
    perform public.submit_checkin(p, repeat('x', 281));
    raise exception 'FAIL: a 281-character check-in note was saved';
  exception when check_violation then null;
  end;
  perform public.submit_checkin(p, null);
  if (select count(*) from public.project_checkins where project_id = p) <> 2 then
    raise exception 'FAIL: B should now see 2 check-ins';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000022a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  t2 constant uuid := '00000000-0000-4000-8000-000000220102';
begin
  if (select count(*) from public.task_progress where task_id = t2) <> 0 then
    raise exception 'FAIL: A can read B''s progress entries';
  end if;
  if (select count(*) from public.project_checkins) <> 2 then
    raise exception 'FAIL: A should see both check-ins';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000022c3","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  f1 constant uuid := '00000000-0000-4000-8000-0000000022f1';
  c  constant uuid := '00000000-0000-4000-8000-0000000022c3';
  p  constant uuid := '00000000-0000-4000-8000-000000220001';
  t1 constant uuid := '00000000-0000-4000-8000-000000220101';
begin
  if (select count(*) from public.projects) <> 0
     or (select count(*) from public.project_tasks) <> 0
     or (select count(*) from public.task_progress) <> 0
     or (select count(*) from public.project_checkins) <> 0 then
    raise exception 'FAIL: a student outside the pod can read project data';
  end if;
  begin
    insert into public.project_tasks (project_id, title) values (p, 'sneaky');
    raise exception 'FAIL: an outsider added a task';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.projects (pairing_id, title, created_by) values (f1, 'sneaky', c);
    raise exception 'FAIL: an outsider started a project in a pod';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.task_progress (task_id, user_id, progress_value) values (t1, c, 1);
    raise exception 'FAIL: an outsider logged progress';
  exception when insufficient_privilege then null;
  end;
  update public.task_progress set progress_value = 99;
  if found then raise exception 'FAIL: an outsider edited progress'; end if;
  delete from public.task_progress;
  if found then raise exception 'FAIL: an outsider deleted progress'; end if;
  begin
    perform public.submit_checkin(p, 'sneaky');
    raise exception 'FAIL: an outsider checked in';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000022d4","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  a  constant uuid := '00000000-0000-4000-8000-0000000022a1';
  d  constant uuid := '00000000-0000-4000-8000-0000000022d4';
  f2 constant uuid := '00000000-0000-4000-8000-0000000022f2';
  q  constant uuid := '00000000-0000-4000-8000-000000220002';
begin
  insert into public.projects (id, pairing_id, title, created_by) values (q, f2, 'Other group', d);
  if (select count(*) from public.projects) <> 1 then
    raise exception 'FAIL: D should see only their own pod''s project';
  end if;
  if (select count(*) from public.project_tasks) <> 0
     or (select count(*) from public.project_checkins) <> 0 then
    raise exception 'FAIL: D can see another pod''s tasks or check-ins';
  end if;
  begin
    insert into public.project_tasks (project_id, title, owner_id) values (q, 'bad owner', a);
    raise exception 'FAIL: D gave a task to someone in another pod';
  exception when sqlstate 'SP009' then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000022e5","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  f1 constant uuid := '00000000-0000-4000-8000-0000000022f1';
  o  constant uuid := '00000000-0000-4000-8000-0000000022e5';
begin
  if (select count(*) from public.projects) <> 0
     or (select count(*) from public.project_tasks) <> 0
     or (select count(*) from public.task_progress) <> 0
     or (select count(*) from public.project_checkins) <> 0 then
    raise exception 'FAIL: an organizer can read project data';
  end if;
  begin
    insert into public.projects (pairing_id, title, created_by) values (f1, 'org', o);
    raise exception 'FAIL: an organizer started a project';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role anon;
do $$
begin
  begin perform 1 from public.projects; raise exception 'FAIL: anon read projects';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.project_tasks; raise exception 'FAIL: anon read tasks';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.task_progress; raise exception 'FAIL: anon read progress';
  exception when insufficient_privilege then null; end;
  begin update public.task_progress set progress_value = 99; raise exception 'FAIL: anon edited progress';
  exception when insufficient_privilege then null; end;
  begin delete from public.task_progress; raise exception 'FAIL: anon deleted progress';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.project_checkins; raise exception 'FAIL: anon read check-ins';
  exception when insufficient_privilege then null; end;
  begin perform public.submit_checkin('00000000-0000-4000-8000-000000220001', null);
    raise exception 'FAIL: anon called submit_checkin';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$
declare
  p  constant uuid := '00000000-0000-4000-8000-000000220001';
  t1 constant uuid := '00000000-0000-4000-8000-000000220101';
  t2 constant uuid := '00000000-0000-4000-8000-000000220102';
  l1 constant uuid := '00000000-0000-4000-8000-000000220201';
  lb constant uuid := '00000000-0000-4000-8000-000000220203';
begin
  if (select progress_value from public.task_progress where id = l1) <> 320 then
    raise exception 'FAIL: A''s log was changed by someone else';
  end if;
  if not exists (select 1 from public.projects where id = p) then
    raise exception 'FAIL: the project was deleted by a non-creator';
  end if;
  delete from public.pairing_members
   where pairing_id = '00000000-0000-4000-8000-0000000022f1'
     and user_id = '00000000-0000-4000-8000-0000000022b2';
  if (select owner_id from public.project_tasks where id = t2) is not null then
    raise exception 'FAIL: a task kept its owner after they left the pod';
  end if;
  if (select owner_id from public.project_tasks where id = t1) is null then
    raise exception 'FAIL: a task lost its owner when someone else left';
  end if;
  if not exists (select 1 from public.task_progress where id = lb) then
    raise exception 'FAIL: leaving the pod deleted the leaver''s progress';
  end if;
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000022a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  delete from public.projects where id = '00000000-0000-4000-8000-000000220001';
  if found then
    raise exception 'FAIL: the creator deleted a project with a teammate''s work in it';
  end if;
end $$;
reset role;
delete from public.projects where id = '00000000-0000-4000-8000-000000220001';
do $$
begin
  if exists (select 1 from public.project_tasks where project_id = '00000000-0000-4000-8000-000000220001')
     or exists (select 1 from public.task_progress where id in
                ('00000000-0000-4000-8000-000000220201', '00000000-0000-4000-8000-000000220203'))
     or exists (select 1 from public.project_checkins where project_id = '00000000-0000-4000-8000-000000220001') then
    raise exception 'FAIL: deleting a project left tasks, progress or check-ins behind';
  end if;
end $$;
reset role;
rollback to savepoint t;
savepoint t;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000046a1', 'rls-test-ta@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000046b2', 'rls-test-tb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000046e5', 'rls-test-to@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000046e6', 'rls-test-tp@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000046f6', 'rls-test-tx@andrew.ac.jp', 'authenticated', 'authenticated');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000046c1a5', 'RLS test class K', 'Test', 'test', '00000000-0000-4000-8000-0000000046e5'),
  ('00000000-0000-4000-8000-00000046c2a5', 'RLS test class K2', 'Test', 'test', '00000000-0000-4000-8000-0000000046e6');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000046a1', '00000000-0000-4000-8000-00000046c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000046b2', '00000000-0000-4000-8000-00000046c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000046f6', '00000000-0000-4000-8000-00000046c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000046e5', '00000000-0000-4000-8000-00000046c1a5', 'organizer'),
  ('00000000-0000-4000-8000-0000000046e6', '00000000-0000-4000-8000-00000046c2a5', 'organizer')
on conflict (user_id, class_id) do nothing;
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000046f1', '00000000-0000-4000-8000-00000046c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000046f1', '00000000-0000-4000-8000-0000000046a1'),
  ('00000000-0000-4000-8000-0000000046f1', '00000000-0000-4000-8000-0000000046b2');
insert into public.projects (id, pairing_id, title, created_by) values
  ('00000000-0000-4000-8000-000000460001', '00000000-0000-4000-8000-0000000046f1', 'J',
   '00000000-0000-4000-8000-0000000046a1');
insert into public.project_tasks (id, project_id, title, owner_id, metric, unit, target_amount, status) values
  ('00000000-0000-4000-8000-000000460101', '00000000-0000-4000-8000-000000460001', 'Slides',
   '00000000-0000-4000-8000-0000000046a1', 'count', 'slides', 10, 'doing');
insert into public.task_progress (task_id, user_id, progress_value, note) values
  ('00000000-0000-4000-8000-000000460101', '00000000-0000-4000-8000-0000000046a1', 5, 'PRIVATE-MEMO');
insert into public.project_links (project_id, title, url, added_by) values
  ('00000000-0000-4000-8000-000000460001', 'Shared folder', 'https://example.com/folder',
   '00000000-0000-4000-8000-0000000046a1');
insert into public.project_checkins (project_id, user_id, round_start, note, snapshot, created_at) values
  ('00000000-0000-4000-8000-000000460001', '00000000-0000-4000-8000-0000000046a1', date '2026-11-01',
   'OLD-NOTE', '[]'::jsonb, private.teacher_view_since() - interval '1 day'),
  ('00000000-0000-4000-8000-000000460001', '00000000-0000-4000-8000-0000000046b2', date '2026-11-20',
   'NEW-NOTE', '[{"task_id":"00000000-0000-4000-8000-000000460101","title":"Slides","total":5}]'::jsonb,
   private.teacher_view_since() + interval '1 day');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000046e5","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  b jsonb;
  r record;
begin
  select * into r from public.organizer_class_teams('00000000-0000-4000-8000-00000046c1a5');
  if r.project_id is distinct from '00000000-0000-4000-8000-000000460001'::uuid or r.team_no <> 1 then
    raise exception 'FAIL: the organizer should list team 1 with project J: %', r;
  end if;
  b := public.organizer_team_board('00000000-0000-4000-8000-000000460001');
  if b is null or b->'project'->>'title' <> 'J' or jsonb_array_length(b->'team'->'members') <> 2 then
    raise exception 'FAIL: the organizer should read the board: %', b;
  end if;
  if (b->'tasks'->0->>'total')::numeric <> 5 or b->'tasks'->0->>'owner' is null then
    raise exception 'FAIL: the board should show the task''s owner and total: %', b->'tasks';
  end if;
  if jsonb_array_length(b->'checkins') <> 1 or b->'checkins'->0->>'note' <> 'NEW-NOTE' then
    raise exception 'FAIL: only check-ins made after the view began are shown: %', b->'checkins';
  end if;
  if jsonb_array_length(b->'links') <> 1 then
    raise exception 'FAIL: the board should show the team''s links';
  end if;
  if b::text like '%OLD-NOTE%' or b::text like '%PRIVATE-MEMO%' or b::text like '%@andrew.ac.jp%'
     or b::text like '%0000000046a1%' then
    raise exception 'FAIL: the board leaked an old note, a memo, an email or a user id';
  end if;
  if exists (select 1 from public.project_tasks) or exists (select 1 from public.project_checkins)
     or exists (select 1 from public.task_progress) or exists (select 1 from public.project_links) then
    raise exception 'FAIL: the organizer must not read the team''s tables directly';
  end if;
  update public.project_tasks set title = 'hacked' where id = '00000000-0000-4000-8000-000000460101';
  if found then raise exception 'FAIL: the organizer must not edit a task'; end if;
end $$;
do $$
declare
  u text;
begin
  foreach u in array array['00000000-0000-4000-8000-0000000046e6', '00000000-0000-4000-8000-0000000046a1',
                           '00000000-0000-4000-8000-0000000046f6'] loop
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', u), true);
    if public.organizer_team_board('00000000-0000-4000-8000-000000460001') is not null then
      raise exception 'FAIL: % must not read the teacher''s board', u;
    end if;
    if exists (select 1 from public.organizer_class_teams('00000000-0000-4000-8000-00000046c1a5')) then
      raise exception 'FAIL: % must not list the class''s teams', u;
    end if;
  end loop;
end $$;
reset role;
set local role anon;
do $$
begin
  begin
    perform public.organizer_team_board('00000000-0000-4000-8000-000000460001');
    raise exception 'FAIL: anon must not run organizer_team_board';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.organizer_class_teams('00000000-0000-4000-8000-00000046c1a5');
    raise exception 'FAIL: anon must not run organizer_class_teams';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
reset role;
rollback to savepoint t;
savepoint t;
do $$
declare
  missing text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into missing
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where (n.nspname, p.proname) in (
           ('public', 'keep_class_project_link'), ('public', 'keep_project_identity'),
           ('public', 'keep_task_progress_identity'), ('public', 'set_task_progress_time'),
           ('public', 'keep_task_source'), ('public', 'keep_meeting_vote_identity'),
           ('public', 'keep_project_status'), ('public', 'checkin_round_start'),
           ('private', 'teacher_view_since'))
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%');
  if missing is not null then
    raise exception 'FAIL: these functions have no fixed search_path: %', missing;
  end if;
  if (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where (n.nspname, p.proname) in (
           ('public', 'keep_class_project_link'), ('public', 'keep_project_identity'),
           ('public', 'keep_task_progress_identity'), ('public', 'set_task_progress_time'),
           ('public', 'keep_task_source'), ('public', 'keep_meeting_vote_identity'),
           ('public', 'keep_project_status'), ('public', 'checkin_round_start'),
           ('private', 'teacher_view_since'))) <> 9 then
    raise exception 'FAIL: expected the nine functions 0060 fixes';
  end if;
end $$;
do $$
declare
  bad text;
begin
  select string_agg(tablename || ': ' || policyname, '; ') into bad
    from pg_policies
   where schemaname = 'public'
     and replace(coalesce(qual, '') || ' ' || coalesce(with_check, ''),
                 '( SELECT auth.uid() AS uid)', '') like '%auth.uid()%';
  if bad is not null then
    raise exception 'FAIL: these policies call auth.uid() once per row: %', bad;
  end if;
end $$;
do $$
declare
  bad text;
begin
  select string_agg(c.conrelid::regclass::text || ' (' || c.conname || ')', ', ') into bad
    from pg_constraint c
    join pg_namespace n on n.oid = c.connamespace
   where c.contype = 'f'
     and n.nspname = 'public'
     and not exists (
       select 1 from pg_index i
        where i.indrelid = c.conrelid
          and (string_to_array(i.indkey::text, ' ')::int2[])[1:cardinality(c.conkey)] = c.conkey
     );
  if bad is not null then
    raise exception 'FAIL: these foreign keys have no index: %', bad;
  end if;
end $$;
reset role;
rollback to savepoint t;
select 'dry run passed: 0066 with 4 tests' as result;
rollback;
