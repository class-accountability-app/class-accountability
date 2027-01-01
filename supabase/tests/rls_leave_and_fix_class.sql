-- =============================================================================
-- rls_leave_and_fix_class.sql — tests for 0064
-- =============================================================================
-- ONE transaction that ends in ROLLBACK, like the other files here.
-- Success is the final row: result = 'all RLS tests passed'.
--
-- T teaches class C (A and B in one team, L alone in another, N in no team)
-- and class E (empty). O teaches another class. X is in no class.
-- =============================================================================

begin;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000064a1', 'rls-test-la@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000064b2', 'rls-test-lb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000064c3', 'rls-test-ll@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000064d4', 'rls-test-ln@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000064e5', 'rls-test-lt@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000064e6', 'rls-test-lo@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000064f7', 'rls-test-lx@andrew.ac.jp', 'authenticated', 'authenticated');

insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000064c001', 'RLS class C', 'U', 'T', '00000000-0000-4000-8000-0000000064e5'),
  ('00000000-0000-4000-8000-00000064c002', 'RLS class E', 'U', 'T', '00000000-0000-4000-8000-0000000064e5'),
  ('00000000-0000-4000-8000-00000064c003', 'RLS class O', 'U', 'T', '00000000-0000-4000-8000-0000000064e6');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000064e5', '00000000-0000-4000-8000-00000064c001', 'organizer'),
  ('00000000-0000-4000-8000-0000000064e5', '00000000-0000-4000-8000-00000064c002', 'organizer'),
  ('00000000-0000-4000-8000-0000000064e6', '00000000-0000-4000-8000-00000064c003', 'organizer'),
  ('00000000-0000-4000-8000-0000000064a1', '00000000-0000-4000-8000-00000064c001', 'student'),
  ('00000000-0000-4000-8000-0000000064b2', '00000000-0000-4000-8000-00000064c001', 'student'),
  ('00000000-0000-4000-8000-0000000064c3', '00000000-0000-4000-8000-00000064c001', 'student'),
  ('00000000-0000-4000-8000-0000000064d4', '00000000-0000-4000-8000-00000064c001', 'student')
on conflict (user_id, class_id) do nothing;
-- Whatever plan the trigger gave them, C can take students this semester.
insert into public.class_plans (class_id, organizer_id, term_start, kind) values
  ('00000000-0000-4000-8000-00000064c001', '00000000-0000-4000-8000-0000000064e5', public.term_start(public.tokyo_today()), 'legacy')
on conflict (class_id, term_start) do nothing;

-- The database gives each class its own code; kept for the sessions below.
select set_config('test.code', (select join_code from public.classes where id = '00000000-0000-4000-8000-00000064c001'), true);

insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-000000640f01', '00000000-0000-4000-8000-00000064c001'),
  ('00000000-0000-4000-8000-000000640f02', '00000000-0000-4000-8000-00000064c001');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-000000640f01', '00000000-0000-4000-8000-0000000064a1'),
  ('00000000-0000-4000-8000-000000640f01', '00000000-0000-4000-8000-0000000064b2'),
  ('00000000-0000-4000-8000-000000640f02', '00000000-0000-4000-8000-0000000064c3');
insert into public.projects (id, pairing_id, title, created_by) values
  ('00000000-0000-4000-8000-000000641001', '00000000-0000-4000-8000-000000640f01', 'P', '00000000-0000-4000-8000-0000000064a1');
insert into public.project_tasks (id, project_id, title, owner_id, metric, unit) values
  ('00000000-0000-4000-8000-000000642001', '00000000-0000-4000-8000-000000641001', 'ta', '00000000-0000-4000-8000-0000000064a1', 'count', 'x');
insert into public.task_progress (task_id, user_id, progress_value) values
  ('00000000-0000-4000-8000-000000642001', '00000000-0000-4000-8000-0000000064a1', 3);
insert into public.pod_invitations (pod_id, class_id, inviter_id, invitee_id, kind) values
  ('00000000-0000-4000-8000-000000640f01', '00000000-0000-4000-8000-00000064c001',
   '00000000-0000-4000-8000-0000000064a1', '00000000-0000-4000-8000-0000000064d4', 'invite');

-- =============================================================================
-- Who may not: a student, another class's organizer, someone in no class
-- =============================================================================
create function pg_temp.may_not_manage(who text) returns void language plpgsql as $$
declare
  c constant uuid := '00000000-0000-4000-8000-00000064c001';
  stmt text;
begin
  foreach stmt in array array[
    format('select public.organizer_remove_student(%L, %L)', c, '00000000-0000-4000-8000-0000000064a1'),
    format('select public.update_class(%L, %L, %L, %L)', c, 'x', 'x', 'x'),
    format('select public.set_class_closed(%L, true)', c),
    format('select public.delete_class(%L)', c)
  ] loop
    begin
      execute stmt;
      raise exception 'FAIL: % ran %', who, stmt;
    exception when insufficient_privilege then null;
    end;
  end loop;
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000064b2","role":"authenticated"}', true);
set local role authenticated;
select pg_temp.may_not_manage('a student');
do $$
begin
  begin
    update public.classes set closed_at = now() where id = '00000000-0000-4000-8000-00000064c001';
    if found then raise exception 'FAIL: a student closed the class directly'; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.class_memberships where class_id = '00000000-0000-4000-8000-00000064c001';
    if found then raise exception 'FAIL: a student deleted memberships directly'; end if;
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000064e6","role":"authenticated"}', true);
select pg_temp.may_not_manage('another class''s organizer');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000064f7","role":"authenticated"}', true);
select pg_temp.may_not_manage('someone in no class');
do $$
begin
  perform public.leave_class('00000000-0000-4000-8000-00000064c001');
  raise exception 'FAIL: someone left a class they are not in';
exception when sqlstate 'SP003' then null;
end $$;

reset role;
set local role anon;
do $$
begin
  begin
    perform public.leave_class('00000000-0000-4000-8000-00000064c001');
    raise exception 'FAIL: anon may call leave_class';
  exception when insufficient_privilege then null;
  end;
end $$;
select pg_temp.may_not_manage('anon');
reset role;

-- =============================================================================
-- A leaves the class
-- =============================================================================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000064a1","role":"authenticated"}', true);
set local role authenticated;
select public.leave_class('00000000-0000-4000-8000-00000064c001');
do $$
begin
  if exists (select 1 from public.classes where id = '00000000-0000-4000-8000-00000064c001')
     or exists (select 1 from public.projects where id = '00000000-0000-4000-8000-000000641001') then
    raise exception 'FAIL: someone who left still sees the class or the project';
  end if;
end $$;
reset role;
do $$
begin
  if exists (select 1 from public.class_memberships where user_id = '00000000-0000-4000-8000-0000000064a1')
     or exists (select 1 from public.pairing_members where user_id = '00000000-0000-4000-8000-0000000064a1') then
    raise exception 'FAIL: leaving the class left a membership behind';
  end if;
  if exists (select 1 from public.pod_invitations where inviter_id = '00000000-0000-4000-8000-0000000064a1') then
    raise exception 'FAIL: a leaver''s pending invitation is still there';
  end if;
  if (select owner_id from public.project_tasks where id = '00000000-0000-4000-8000-000000642001') is not null then
    raise exception 'FAIL: the leaver''s task should be unassigned';
  end if;
  if (select sum(progress_value) from public.task_progress where task_id = '00000000-0000-4000-8000-000000642001') <> 3 then
    raise exception 'FAIL: the team''s number should stay';
  end if;
  if not exists (select 1 from public.pairings where id = '00000000-0000-4000-8000-000000640f01') then
    raise exception 'FAIL: B''s team should stay';
  end if;
end $$;

-- And joins again with the code.
set local role authenticated;
do $$
begin
  if public.join_class_by_code(current_setting('test.code')) is distinct from '00000000-0000-4000-8000-00000064c001'::uuid then
    raise exception 'FAIL: A could not join again';
  end if;
end $$;

-- =============================================================================
-- T, the organizer
-- =============================================================================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000064e5","role":"authenticated"}', true);
do $$
declare
  c constant uuid := '00000000-0000-4000-8000-00000064c001';
  bad text;
begin
  begin
    perform public.leave_class(c);
    raise exception 'FAIL: the organizer left their class';
  exception when sqlstate 'SP003' then null;
  end;
  begin
    perform public.organizer_remove_student(c, '00000000-0000-4000-8000-0000000064e5');
    raise exception 'FAIL: the organizer removed themselves';
  exception when sqlstate 'SP003' then null;
  end;

  perform public.update_class(c, '  Fixed  ', 'New U', '2026 Fall');
  if not exists (select 1 from public.classes where id = c and name = 'Fixed' and university = 'New U' and term = '2026 Fall') then
    raise exception 'FAIL: the class was not corrected';
  end if;
  foreach bad in array array['', '   ', repeat('x', 101), E'a\nb'] loop
    begin
      perform public.update_class(c, bad, 'U', 'T');
      raise exception 'FAIL: a bad class name was accepted';
    exception when check_violation then null;
    end;
  end loop;

  -- L was alone: the team goes too.
  perform public.organizer_remove_student(c, '00000000-0000-4000-8000-0000000064c3');

  begin
    perform public.delete_class(c);
    raise exception 'FAIL: a class with students was deleted';
  exception when sqlstate 'SP024' then null;
  end;
  begin
    perform public.delete_my_account();
    raise exception 'FAIL: the organizer of an open class with students deleted their account';
  exception when sqlstate 'SP004' then null;
  end;

  perform public.set_class_closed(c, true);
end $$;
reset role;
do $$
begin
  if exists (select 1 from public.pairings where id = '00000000-0000-4000-8000-000000640f02')
     or exists (select 1 from public.class_memberships where user_id = '00000000-0000-4000-8000-0000000064c3') then
    raise exception 'FAIL: L is still in the class or their empty team is still there';
  end if;
end $$;

-- =============================================================================
-- Closed: nobody new, no automatic reminders; its students keep everything
-- =============================================================================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000064f7","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if (select takes_students from public.class_by_join_code(current_setting('test.code'))) is not false then
    raise exception 'FAIL: a closed class says it takes new students';
  end if;
  perform public.join_class_by_code(current_setting('test.code'));
  raise exception 'FAIL: X joined a closed class';
exception when sqlstate 'SP023' then null;
end $$;
reset role;
do $$
declare
  team_code text := (select code from public.pod_join_codes where pod_id = '00000000-0000-4000-8000-000000640f01');
begin
  perform public.join_pod_by_code(team_code);
  raise exception 'FAIL: X joined a closed class with a team code';
exception when sqlstate 'SP023' then null;
end $$;

insert into public.push_events (user_id, kind, ref_key, task_id) values
  ('00000000-0000-4000-8000-0000000064b2', 'task_stalled', 'rls64-1', '00000000-0000-4000-8000-000000642001');
insert into public.push_events (user_id, kind, ref_key, project_id) values
  ('00000000-0000-4000-8000-0000000064b2', 'checkin_due', 'rls64-2', '00000000-0000-4000-8000-000000641001');
insert into public.push_events (user_id, kind, ref_key, class_id) values
  ('00000000-0000-4000-8000-0000000064e5', 'team_inactive', 'rls64-3', '00000000-0000-4000-8000-00000064c001');
do $$
declare
  a uuid;
begin
  if exists (select 1 from public.push_events where ref_key like 'rls64-%') then
    raise exception 'FAIL: a closed class queued a reminder';
  end if;
  insert into public.class_announcements (class_id, body) values ('00000000-0000-4000-8000-00000064c001', 'bye') returning id into a;
  if not exists (select 1 from public.push_events where announcement_id = a) then
    raise exception 'FAIL: an announcement in a closed class should still arrive';
  end if;
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000064b2","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if not exists (select 1 from public.classes where id = '00000000-0000-4000-8000-00000064c001' and closed_at is not null) then
    raise exception 'FAIL: a student should see that the class is closed';
  end if;
  update public.project_tasks set owner_id = '00000000-0000-4000-8000-0000000064b2'
  where id = '00000000-0000-4000-8000-000000642001';
  if not found then raise exception 'FAIL: the board should keep working in a closed class'; end if;
  -- Pressing the join link again is still "already in it".
  perform public.join_class_by_code(current_setting('test.code'));
end $$;

-- Reopened: X can join and reminders are queued again.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000064e5","role":"authenticated"}', true);
select public.set_class_closed('00000000-0000-4000-8000-00000064c001', false);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000064f7","role":"authenticated"}', true);
select public.join_class_by_code(current_setting('test.code'));
select public.leave_class('00000000-0000-4000-8000-00000064c001');
reset role;
insert into public.push_events (user_id, kind, ref_key, project_id) values
  ('00000000-0000-4000-8000-0000000064b2', 'checkin_due', 'rls64-4', '00000000-0000-4000-8000-000000641001');
do $$
begin
  if not exists (select 1 from public.push_events where ref_key = 'rls64-4') then
    raise exception 'FAIL: an open class should queue reminders';
  end if;
end $$;

-- =============================================================================
-- Deleting a class, then T's account
-- =============================================================================
insert into public.class_plans (class_id, organizer_id, term_start, kind) values
  ('00000000-0000-4000-8000-00000064c002', '00000000-0000-4000-8000-0000000064e5', date '2030-04-01', 'paid');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000064e5","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.delete_class('00000000-0000-4000-8000-00000064c002');
  raise exception 'FAIL: a class with a paid plan was deleted';
exception when sqlstate 'SP024' then null;
end $$;
reset role;
do $$ begin
  delete from public.class_plans where class_id = '00000000-0000-4000-8000-00000064c002' and kind = 'paid';
end $$;
set local role authenticated;
select public.delete_class('00000000-0000-4000-8000-00000064c002');
select public.set_class_closed('00000000-0000-4000-8000-00000064c001', true);
select public.delete_my_account();
reset role;
do $$
begin
  if exists (select 1 from public.classes where id = '00000000-0000-4000-8000-00000064c002') then
    raise exception 'FAIL: the empty class is still there';
  end if;
  if exists (select 1 from auth.users where id = '00000000-0000-4000-8000-0000000064e5') then
    raise exception 'FAIL: T''s account is still there';
  end if;
  if not exists (select 1 from public.classes where id = '00000000-0000-4000-8000-00000064c001' and created_by is null)
     or not exists (select 1 from public.projects where id = '00000000-0000-4000-8000-000000641001') then
    raise exception 'FAIL: a closed class should stay with its students';
  end if;
end $$;

-- The class goes with its last student: A and N leave, B deletes the account.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000064a1","role":"authenticated"}', true);
set local role authenticated;
select public.leave_class('00000000-0000-4000-8000-00000064c001');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000064b2","role":"authenticated"}', true);
select public.delete_my_account();
reset role;
do $$
begin
  if not exists (select 1 from public.classes where id = '00000000-0000-4000-8000-00000064c001') then
    raise exception 'FAIL: the class went while N was still in it';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000064d4","role":"authenticated"}', true);
set local role authenticated;
select public.leave_class('00000000-0000-4000-8000-00000064c001');
reset role;
do $$
begin
  if exists (select 1 from public.classes where id = '00000000-0000-4000-8000-00000064c001') then
    raise exception 'FAIL: a class nobody is in was left behind';
  end if;
end $$;

-- The same when the last student deletes their account.
insert into public.classes (id, name, university, term, closed_at) values
  ('00000000-0000-4000-8000-00000064c004', 'RLS class Z', 'U', 'T', null);
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000064d4', '00000000-0000-4000-8000-00000064c004', 'student');
set local role authenticated;
select public.delete_my_account();
reset role;
do $$
begin
  if exists (select 1 from public.classes where id = '00000000-0000-4000-8000-00000064c004') then
    raise exception 'FAIL: deleting the last student''s account left the class behind';
  end if;
end $$;

select 'all RLS tests passed' as result;
rollback;
