-- =============================================================================
-- dry65.sql — dry run of 0065 with tests
-- =============================================================================
-- Paste this whole file into the Supabase dashboard's SQL editor and run it.
-- It is ONE transaction that ends in ROLLBACK: nothing is kept. Success is the
-- final row: result = 'dry run passed: 0065 with 4 tests'. A failure
-- shows 'FAIL: ...' instead.
-- Made from the migration, rls_new_class_code, rls_team_join_code,
-- rls_leave_and_fix_class and rls_db_hardening (each without its own
-- begin/rollback, comment lines left out, each rolled back to a savepoint).
-- Regenerate it if any of those files change.
-- =============================================================================
begin;
set local lock_timeout = '10s';
create or replace function public.new_class_join_code(p_class uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  fresh text;
begin
  if not public.is_class_organizer(p_class) then
    raise exception 'only the class organizer can change the code' using errcode = '42501';
  end if;
  fresh := public.generate_pod_join_code();
  update classes set join_code = fresh where id = p_class;
  update pod_join_codes j
  set code = public.generate_pod_join_code(), created_at = now()
  from pairings p
  where p.id = j.pod_id and p.class_id = p_class;
  return fresh;
end;
$$;
revoke execute on function public.new_class_join_code(uuid) from public, anon;
grant execute on function public.new_class_join_code(uuid) to authenticated;
savepoint t;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000065a1', 'rls-test-na@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000065b2', 'rls-test-nb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000065c3', 'rls-test-nr@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000065e5', 'rls-test-nt@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000065e6', 'rls-test-no@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000065f7', 'rls-test-nx@andrew.ac.jp', 'authenticated', 'authenticated');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000065c001', 'RLS class C', 'U', 'T', '00000000-0000-4000-8000-0000000065e5'),
  ('00000000-0000-4000-8000-00000065c002', 'RLS class D', 'U', 'T', '00000000-0000-4000-8000-0000000065e6');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000065e5', '00000000-0000-4000-8000-00000065c001', 'organizer'),
  ('00000000-0000-4000-8000-0000000065e6', '00000000-0000-4000-8000-00000065c002', 'organizer'),
  ('00000000-0000-4000-8000-0000000065a1', '00000000-0000-4000-8000-00000065c001', 'student'),
  ('00000000-0000-4000-8000-0000000065b2', '00000000-0000-4000-8000-00000065c001', 'student'),
  ('00000000-0000-4000-8000-0000000065c3', '00000000-0000-4000-8000-00000065c001', 'student')
on conflict (user_id, class_id) do nothing;
insert into public.class_plans (class_id, organizer_id, term_start, kind) values
  ('00000000-0000-4000-8000-00000065c001', '00000000-0000-4000-8000-0000000065e5', public.term_start(public.tokyo_today()), 'legacy')
on conflict (class_id, term_start) do nothing;
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-000000650f01', '00000000-0000-4000-8000-00000065c001'),
  ('00000000-0000-4000-8000-000000650f02', '00000000-0000-4000-8000-00000065c002');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-000000650f01', '00000000-0000-4000-8000-0000000065a1'),
  ('00000000-0000-4000-8000-000000650f01', '00000000-0000-4000-8000-0000000065b2'),
  ('00000000-0000-4000-8000-000000650f01', '00000000-0000-4000-8000-0000000065c3');
select set_config('test.class', (select join_code from public.classes where id = '00000000-0000-4000-8000-00000065c001'), true),
       set_config('test.team', (select code from public.pod_join_codes where pod_id = '00000000-0000-4000-8000-000000650f01'), true),
       set_config('test.other', (select c.join_code || j.code from public.classes c, public.pod_join_codes j
          where c.id = '00000000-0000-4000-8000-00000065c002' and j.pod_id = '00000000-0000-4000-8000-000000650f02'), true);
create function pg_temp.may_not_renew(who text) returns void language plpgsql as $$
begin
  perform public.new_class_join_code('00000000-0000-4000-8000-00000065c001');
  raise exception 'FAIL: % changed the class code', who;
exception when insufficient_privilege then null;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000065a1","role":"authenticated"}', true);
set local role authenticated;
select pg_temp.may_not_renew('a student');
do $$
begin
  update public.classes set join_code = 'AAAAAAAA' where id = '00000000-0000-4000-8000-00000065c001';
  if found then raise exception 'FAIL: a student wrote the class code directly'; end if;
exception when insufficient_privilege then null;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000065e6","role":"authenticated"}', true);
select pg_temp.may_not_renew('another class''s organizer');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000065f7","role":"authenticated"}', true);
select pg_temp.may_not_renew('someone in no class');
reset role;
set local role anon;
select pg_temp.may_not_renew('anon');
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000065e5","role":"authenticated"}', true);
set local role authenticated;
select public.organizer_remove_student('00000000-0000-4000-8000-00000065c001', '00000000-0000-4000-8000-0000000065c3');
select set_config('test.fresh', public.new_class_join_code('00000000-0000-4000-8000-00000065c001'), true);
do $$
begin
  if (select join_code from public.classes where id = '00000000-0000-4000-8000-00000065c001') <> current_setting('test.fresh')
     or current_setting('test.fresh') = current_setting('test.class') then
    raise exception 'FAIL: the organizer should see the new code';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000065c3","role":"authenticated"}', true);
do $$
begin
  if exists (select 1 from public.class_by_join_code(current_setting('test.class'))) then
    raise exception 'FAIL: the old class code still shows the class';
  end if;
  if exists (select 1 from public.pod_by_join_code(current_setting('test.team'))) then
    raise exception 'FAIL: the old team code still shows the team';
  end if;
  begin
    perform public.join_class_by_code(current_setting('test.class'));
  exception when others then null;
  end;
  begin
    perform public.join_pod_by_code(current_setting('test.team'));
    raise exception 'FAIL: the old team code still works';
  exception when sqlstate 'SP015' then null;
  end;
end $$;
reset role;
do $$
begin
  if exists (select 1 from public.class_memberships where user_id = '00000000-0000-4000-8000-0000000065c3') then
    raise exception 'FAIL: a removed student came back with an old code';
  end if;
  if (select count(*) from public.class_memberships where class_id = '00000000-0000-4000-8000-00000065c001') <> 3
     or (select count(*) from public.pairing_members where pairing_id = '00000000-0000-4000-8000-000000650f01') <> 2 then
    raise exception 'FAIL: a new code must not move anyone';
  end if;
  if (select c.join_code || j.code from public.classes c, public.pod_join_codes j
      where c.id = '00000000-0000-4000-8000-00000065c002' and j.pod_id = '00000000-0000-4000-8000-000000650f02')
     <> current_setting('test.other') then
    raise exception 'FAIL: another class''s codes changed';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000065a1","role":"authenticated"}', true);
set local role authenticated;
select set_config('test.team2', (select code from public.pod_join_codes where pod_id = '00000000-0000-4000-8000-000000650f01'), true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000065f7","role":"authenticated"}', true);
do $$
begin
  if public.join_class_by_code(current_setting('test.fresh')) is distinct from '00000000-0000-4000-8000-00000065c001'::uuid then
    raise exception 'FAIL: the new class code does not work';
  end if;
  if public.join_pod_by_code(current_setting('test.team2')) is distinct from '00000000-0000-4000-8000-000000650f01'::uuid then
    raise exception 'FAIL: the new team code does not work';
  end if;
end $$;
reset role;
reset role;
rollback to savepoint t;
savepoint t;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000028a1', 'rls-test-ja@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000028c3', 'rls-test-jc@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000028d4', 'rls-test-jd@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000028e5', 'rls-test-jo@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000028f6', 'rls-test-jn@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000002811', 'rls-test-js1@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000002812', 'rls-test-js2@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000002813', 'rls-test-js3@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000028ee', 'rls-test-je@andrew.ac.jp', 'authenticated', 'authenticated');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000028c1a5', 'RLS test class K', 'Test', 'test',
   '00000000-0000-4000-8000-0000000028e5');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000028a1', '00000000-0000-4000-8000-00000028c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000028c3', '00000000-0000-4000-8000-00000028c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000028d4', '00000000-0000-4000-8000-00000028c1a5', 'student'),
  ('00000000-0000-4000-8000-000000002811', '00000000-0000-4000-8000-00000028c1a5', 'student'),
  ('00000000-0000-4000-8000-000000002812', '00000000-0000-4000-8000-00000028c1a5', 'student'),
  ('00000000-0000-4000-8000-000000002813', '00000000-0000-4000-8000-00000028c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000028ee', '00000000-0000-4000-8000-00000028c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000028e5', '00000000-0000-4000-8000-00000028c1a5', 'organizer');
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000028f1', '00000000-0000-4000-8000-00000028c1a5'),
  ('00000000-0000-4000-8000-0000000028f2', '00000000-0000-4000-8000-00000028c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000028f1', '00000000-0000-4000-8000-0000000028a1'),
  ('00000000-0000-4000-8000-0000000028f2', '00000000-0000-4000-8000-0000000028d4');
do $$
begin
  if (select count(*) from public.pod_join_codes
      where pod_id in ('00000000-0000-4000-8000-0000000028f1', '00000000-0000-4000-8000-0000000028f2')) <> 2 then
    raise exception 'FAIL: every new pod should get a join code';
  end if;
  if exists (select 1 from public.pod_join_codes where code !~ '^[A-HJKMNP-Z2-9]{8}$') then
    raise exception 'FAIL: a code is not 8 characters of the join alphabet';
  end if;
end $$;
select set_config('rls_test.f1_code',
  (select code from public.pod_join_codes where pod_id = '00000000-0000-4000-8000-0000000028f1'), true);
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000028a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  n integer;
begin
  select count(*) into n from public.pod_join_codes;
  if n <> 1 then raise exception 'FAIL: a member should read exactly their own pod''s code, got %', n; end if;
  begin
    insert into public.pod_join_codes (pod_id, code) values ('00000000-0000-4000-8000-0000000028f2', 'AAAAAAAA');
    raise exception 'FAIL: a client must not write codes';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.new_pod_join_code('00000000-0000-4000-8000-0000000028f2');
    raise exception 'FAIL: a non-member must not replace another pod''s code';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000028c3","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  r record;
  pod uuid;
begin
  if exists (select 1 from public.pod_join_codes) then
    raise exception 'FAIL: a classmate outside the pod must not read its code';
  end if;
  select * into r from public.pod_by_join_code(lower(current_setting('rls_test.f1_code')));
  if r.pod_id is distinct from '00000000-0000-4000-8000-0000000028f1' or r.member_count <> 1 or r.is_member or not r.in_class then
    raise exception 'FAIL: pod_by_join_code (lower case) gave %', r;
  end if;
  if exists (select 1 from public.pod_by_join_code('ZZZZZZZZ')) then
    raise exception 'FAIL: an unknown code must find nothing';
  end if;
  pod := public.join_pod_by_code(current_setting('rls_test.f1_code'));
  if pod is distinct from '00000000-0000-4000-8000-0000000028f1' then raise exception 'FAIL: join_pod_by_code returned %', pod; end if;
  perform public.join_pod_by_code(current_setting('rls_test.f1_code'));
  begin
    perform public.join_pod_by_code('ZZZZZZZZ');
    raise exception 'FAIL: an unknown code must be refused';
  exception when sqlstate 'SP015' then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000028f6","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  r record;
begin
  select * into r from public.pod_by_join_code(current_setting('rls_test.f1_code'));
  if r.in_class then raise exception 'FAIL: N is not in the class yet'; end if;
  perform public.join_pod_by_code(current_setting('rls_test.f1_code'));
end $$;
reset role;
do $$
begin
  if not exists (select 1 from public.class_memberships
                 where user_id = '00000000-0000-4000-8000-0000000028f6'
                   and class_id = '00000000-0000-4000-8000-00000028c1a5' and role = 'student') then
    raise exception 'FAIL: joining by team code should add the class membership as a student';
  end if;
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000028d4","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.join_pod_by_code(current_setting('rls_test.f1_code'));
  raise exception 'FAIL: a student already in a pod in this class must be refused';
exception when sqlstate 'SP002' then null;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000028e5","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.pod_join_codes) then
    raise exception 'FAIL: an organizer must not read pod codes';
  end if;
  perform public.join_pod_by_code(current_setting('rls_test.f1_code'));
  raise exception 'FAIL: an organizer must be refused';
exception when sqlstate 'SP003' then null;
end $$;
reset role;
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000028f1', '00000000-0000-4000-8000-000000002811'),
  ('00000000-0000-4000-8000-0000000028f1', '00000000-0000-4000-8000-000000002812'),
  ('00000000-0000-4000-8000-0000000028f1', '00000000-0000-4000-8000-000000002813');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000028ee","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.join_pod_by_code(current_setting('rls_test.f1_code'));
  raise exception 'FAIL: a full team (6) must refuse a new member';
exception when sqlstate 'SP014' then null;
end $$;
reset role;
set local role anon;
do $$
begin
  begin
    perform public.join_pod_by_code('ZZZZZZZZ');
    raise exception 'FAIL: anon must not run join_pod_by_code';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.pod_join_codes;
    raise exception 'FAIL: anon must not read pod_join_codes';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
reset role;
rollback to savepoint t;
savepoint t;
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
insert into public.class_plans (class_id, organizer_id, term_start, kind) values
  ('00000000-0000-4000-8000-00000064c001', '00000000-0000-4000-8000-0000000064e5', public.term_start(public.tokyo_today()), 'legacy')
on conflict (class_id, term_start) do nothing;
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
set local role authenticated;
do $$
begin
  if public.join_class_by_code(current_setting('test.code')) is distinct from '00000000-0000-4000-8000-00000064c001'::uuid then
    raise exception 'FAIL: A could not join again';
  end if;
end $$;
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
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000064f7","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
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
  perform public.join_class_by_code(current_setting('test.code'));
end $$;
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
select 'dry run passed: 0065 with 4 tests' as result;
rollback;
