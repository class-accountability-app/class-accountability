-- =============================================================================
-- rls_class_plans.sql — tests for 0057 (a plan per class and semester)
-- =============================================================================
-- ONE transaction that ends in ROLLBACK, like the other files here.
-- Success is the final row: result = 'all RLS tests passed'.
--
-- Cast (all @andrew.ac.jp):
--   O  organizer of K (made first: takes O's free class) and L (no plan)
--   P  organizer of M, with a department license
--   R  organizer of N1 and N2 (N1's free class turned into an invoice plan)
--   S1 a new student; S2 a student of L already, in team TL; S3 a new student
--   S4 a student of L already, with no team; X an outsider
-- No DELETE anywhere (dry-run rule).
-- =============================================================================

begin;

insert into auth.users (id, email, aud, role)
select ('00000000-0000-4000-8000-0000000057' || lpad(to_hex(n), 2, '0'))::uuid,
       'rls-test-cp' || n || '@andrew.ac.jp', 'authenticated', 'authenticated'
from generate_series(1, 8) n;
-- 01 O, 02 P, 03 R, 04 S1, 05 S2, 06 S3, 07 S4, 08 X

update public.profiles set can_create_classes = true
where id in ('00000000-0000-4000-8000-000000005701',
             '00000000-0000-4000-8000-000000005702',
             '00000000-0000-4000-8000-000000005703');

insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000057c1a1', 'RLS test class K', 'Test', 'test', '00000000-0000-4000-8000-000000005701');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000057c1a2', 'RLS test class L', 'Test', 'test', '00000000-0000-4000-8000-000000005701');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000057c1a3', 'RLS test class M0', 'Test', 'test', '00000000-0000-4000-8000-000000005702'),
  ('00000000-0000-4000-8000-00000057c1a4', 'RLS test class M', 'Test', 'test', '00000000-0000-4000-8000-000000005702');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000057c1a5', 'RLS test class N1', 'Test', 'test', '00000000-0000-4000-8000-000000005703');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000057c1a6', 'RLS test class N2', 'Test', 'test', '00000000-0000-4000-8000-000000005703');

insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-000000005701', '00000000-0000-4000-8000-00000057c1a1', 'organizer'),
  ('00000000-0000-4000-8000-000000005701', '00000000-0000-4000-8000-00000057c1a2', 'organizer'),
  ('00000000-0000-4000-8000-000000005702', '00000000-0000-4000-8000-00000057c1a3', 'organizer'),
  ('00000000-0000-4000-8000-000000005702', '00000000-0000-4000-8000-00000057c1a4', 'organizer'),
  ('00000000-0000-4000-8000-000000005703', '00000000-0000-4000-8000-00000057c1a5', 'organizer'),
  ('00000000-0000-4000-8000-000000005703', '00000000-0000-4000-8000-00000057c1a6', 'organizer')
on conflict (user_id, class_id) do nothing;

-- S2 and S4 were in L before (the SQL editor bypasses the join functions).
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-000000005705', '00000000-0000-4000-8000-00000057c1a2', 'student'),
  ('00000000-0000-4000-8000-000000005707', '00000000-0000-4000-8000-00000057c1a2', 'student');
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000057aa', '00000000-0000-4000-8000-00000057c1a2');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000057aa', '00000000-0000-4000-8000-000000005705');

select set_config('rls.k_code', (select join_code from public.classes where id = '00000000-0000-4000-8000-00000057c1a1'), true);
select set_config('rls.l_code', (select join_code from public.classes where id = '00000000-0000-4000-8000-00000057c1a2'), true);
select set_config('rls.m_code', (select join_code from public.classes where id = '00000000-0000-4000-8000-00000057c1a4'), true);
select set_config('rls.tl_code', (select code from public.pod_join_codes where pod_id = '00000000-0000-4000-8000-0000000057aa'), true);

-- =============================================================================
-- Terms, and what the trigger gave each class
-- =============================================================================
do $$
begin
  if public.term_start(date '2026-12-18') <> date '2026-10-01'
     or public.term_start(date '2027-01-05') <> date '2026-10-01'
     or public.term_start(date '2027-03-31') <> date '2026-10-01'
     or public.term_start(date '2027-04-01') <> date '2027-04-01'
     or public.term_start(date '2027-09-30') <> date '2027-04-01'
     or public.term_start(date '2027-10-01') <> date '2027-10-01' then
    raise exception 'FAIL: term_start is wrong';
  end if;
  if public.term_end(date '2026-10-01') <> date '2027-03-31'
     or public.term_end(date '2027-04-01') <> date '2027-09-30' then
    raise exception 'FAIL: term_end is wrong';
  end if;

  if (select kind from public.class_plans where class_id = '00000000-0000-4000-8000-00000057c1a1') is distinct from 'free' then
    raise exception 'FAIL: O''s first new class should take the free class';
  end if;
  if exists (select 1 from public.class_plans where class_id = '00000000-0000-4000-8000-00000057c1a2') then
    raise exception 'FAIL: O''s second class should have no plan';
  end if;

  begin
    insert into public.class_plans (class_id, organizer_id, term_start, kind)
    values ('00000000-0000-4000-8000-00000057c1a2', '00000000-0000-4000-8000-000000005701',
            public.term_start(public.tokyo_today()), 'free');
    raise exception 'FAIL: a second free class for O in one term';
  exception when unique_violation then null;
  end;
  begin
    insert into public.class_plans (class_id, term_start, kind)
    values ('00000000-0000-4000-8000-00000057c1a2', date '2027-01-01', 'invoice');
    raise exception 'FAIL: a term must start on 1 April or 1 October';
  exception when check_violation then null;
  end;
end $$;

-- Every class that existed before 0057 has a plan this term (while the
-- legacy term lasts).
do $$
begin
  if public.term_start(public.tokyo_today()) = date '2026-10-01' and exists (
    select 1 from public.classes c
    where c.created_at < (select min(created_at) from public.class_plans where kind = 'legacy') + interval '1 second'
      -- this file's own classes: in a dry run they share the migration's now()
      and c.name not like 'RLS test class %'
      and not exists (select 1 from public.class_plans cp where cp.class_id = c.id)
  ) then
    raise exception 'FAIL: a class from before 0057 has no plan';
  end if;
end $$;

-- =============================================================================
-- As S1: K takes new students; L, without a plan, does not
-- =============================================================================
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000005704","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  -- 0074: the codes say so before anyone presses 参加する.
  if (select takes_students from public.class_by_join_code(current_setting('rls.k_code'))) is not true
     or (select takes_students from public.class_by_join_code(current_setting('rls.l_code'))) is not false
     or (select takes_students from public.pod_by_join_code(current_setting('rls.tl_code'))) is not false then
    raise exception 'FAIL: K should say it takes new students, L (by class or team code) that it does not';
  end if;
  if public.join_class_by_code(current_setting('rls.k_code')) is distinct from '00000000-0000-4000-8000-00000057c1a1'::uuid then
    raise exception 'FAIL: S1 should join K (free plan)';
  end if;
  begin
    perform public.join_class_by_code(current_setting('rls.l_code'));
    raise exception 'FAIL: S1 joined L, which has no plan';
  exception when sqlstate 'SP021' then null;
  end;
  begin
    perform public.join_pod_by_code(current_setting('rls.tl_code'));
    raise exception 'FAIL: S1 joined L through a team code';
  exception when sqlstate 'SP021' then null;
  end;
  if exists (select 1 from public.class_plans) then
    raise exception 'FAIL: a student can read class plans';
  end if;
  if exists (select 1 from public.class_plan_status('00000000-0000-4000-8000-00000057c1a1')) then
    raise exception 'FAIL: a student got a plan status';
  end if;
  begin
    perform public.use_free_class('00000000-0000-4000-8000-00000057c1a2');
    raise exception 'FAIL: a student chose a free class';
  exception when insufficient_privilege then null;
  end;
end $$;

-- =============================================================================
-- As S4 (already in L): joining a team in L still works without a plan
-- =============================================================================
reset role;
do $$
begin
  if has_function_privilege('authenticated', 'private.class_takes_students(uuid)', 'execute') then
    raise exception 'FAIL: anyone logged in could ask about any class by its id';
  end if;
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000005707","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if public.join_pod_by_code(current_setting('rls.tl_code')) is distinct from '00000000-0000-4000-8000-0000000057aa'::uuid then
    raise exception 'FAIL: S4, already in L, should join team TL';
  end if;
  if public.join_class_by_code(current_setting('rls.l_code')) is distinct from '00000000-0000-4000-8000-00000057c1a2'::uuid then
    raise exception 'FAIL: a member re-entering L''s code should get L back';
  end if;
end $$;

-- =============================================================================
-- As O: the status of K and L; the free class is used; no writes
-- =============================================================================
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000005701","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  st record;
begin
  select * into st from public.class_plan_status('00000000-0000-4000-8000-00000057c1a1');
  if st.kind is distinct from 'free' or st.covered_until is distinct from public.term_end(st.term_start)
     or st.free_available then
    raise exception 'FAIL: K''s status should be free, to the end of the term, free class used';
  end if;
  select * into st from public.class_plan_status('00000000-0000-4000-8000-00000057c1a2');
  if st.kind is not null or st.covered_until is not null or st.free_available then
    raise exception 'FAIL: L''s status should be no plan, free class used';
  end if;
  if (select count(*) from public.class_plans) <> 1 then
    raise exception 'FAIL: O should read exactly K''s plan';
  end if;
  begin
    perform public.use_free_class('00000000-0000-4000-8000-00000057c1a2');
    raise exception 'FAIL: O used the free class twice in a term';
  exception when sqlstate 'SP022' then null;
  end;
  begin
    insert into public.class_plans (class_id, term_start, kind)
    values ('00000000-0000-4000-8000-00000057c1a2', public.term_start(public.tokyo_today()), 'paid');
    raise exception 'FAIL: an organizer wrote a plan';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.class_plans set kind = 'paid' where class_id = '00000000-0000-4000-8000-00000057c1a1';
    raise exception 'FAIL: an organizer changed a plan';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.use_free_class('00000000-0000-4000-8000-00000057c1a5');
    raise exception 'FAIL: O chose the free class for R''s class';
  exception when insufficient_privilege then null;
  end;
end $$;

-- =============================================================================
-- Invoice (the owner's SQL): L takes new students
-- =============================================================================
reset role;
insert into public.class_plans (class_id, organizer_id, term_start, kind)
select id, created_by, public.term_start(public.tokyo_today()), 'invoice'
from public.classes where id = '00000000-0000-4000-8000-00000057c1a2';

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000005706","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if public.join_pod_by_code(current_setting('rls.tl_code')) is distinct from '00000000-0000-4000-8000-0000000057aa'::uuid then
    raise exception 'FAIL: S3 should join TL once L is paid by invoice';
  end if;
end $$;

-- =============================================================================
-- License: P's second class M is covered while the license lasts
-- =============================================================================
reset role;
insert into private.organizer_licenses (user_id, valid_until, note)
values ('00000000-0000-4000-8000-000000005702', public.tokyo_today() - 1, 'rls test, expired');

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000005704","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if (select takes_students from public.class_by_join_code(current_setting('rls.m_code'))) is not false then
    raise exception 'FAIL: M says it takes new students under an expired license';
  end if;
  begin
    perform public.join_class_by_code(current_setting('rls.m_code'));
    raise exception 'FAIL: an expired license let S1 into M';
  exception when sqlstate 'SP021' then null;
  end;
end $$;

reset role;
update private.organizer_licenses set valid_until = public.tokyo_today() + 30
where user_id = '00000000-0000-4000-8000-000000005702';

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000005704","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if (select takes_students from public.class_by_join_code(current_setting('rls.m_code'))) is not true then
    raise exception 'FAIL: M should say it takes new students under P''s license';
  end if;
  if public.join_class_by_code(current_setting('rls.m_code')) is distinct from '00000000-0000-4000-8000-00000057c1a4'::uuid then
    raise exception 'FAIL: S1 should join M under P''s license';
  end if;
end $$;

reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000005702","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  st record;
begin
  select * into st from public.class_plan_status('00000000-0000-4000-8000-00000057c1a4');
  if st.kind is distinct from 'license' or st.covered_until is distinct from public.tokyo_today() + 30 then
    raise exception 'FAIL: M''s status should be the license, until its last day';
  end if;
  begin
    perform 1 from private.organizer_licenses;
    raise exception 'FAIL: an organizer read the licenses table';
  exception when insufficient_privilege then null;
  end;
end $$;

-- =============================================================================
-- use_free_class: R's free class is free again, R puts it on N2
-- =============================================================================
reset role;
update public.class_plans set kind = 'invoice' where class_id = '00000000-0000-4000-8000-00000057c1a5';

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000005703","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  st record;
begin
  select * into st from public.class_plan_status('00000000-0000-4000-8000-00000057c1a6');
  if st.kind is not null or not st.free_available then
    raise exception 'FAIL: N2 should have no plan with R''s free class available';
  end if;
  perform public.use_free_class('00000000-0000-4000-8000-00000057c1a6');
  perform public.use_free_class('00000000-0000-4000-8000-00000057c1a6');
  select * into st from public.class_plan_status('00000000-0000-4000-8000-00000057c1a6');
  if st.kind is distinct from 'free' or st.free_available then
    raise exception 'FAIL: N2 should now be R''s free class';
  end if;
end $$;

-- =============================================================================
-- As X (outsider): nothing
-- =============================================================================
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000005708","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.class_plans)
     or exists (select 1 from public.class_plan_status('00000000-0000-4000-8000-00000057c1a1')) then
    raise exception 'FAIL: an outsider saw a plan';
  end if;
  begin
    perform public.use_free_class('00000000-0000-4000-8000-00000057c1a2');
    raise exception 'FAIL: an outsider chose a free class';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Logged out: no access to the table or the functions.
reset role;
set local role anon;
do $$
begin
  begin
    perform 1 from public.class_plans;
    raise exception 'FAIL: anon read class_plans';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.class_plan_status('00000000-0000-4000-8000-00000057c1a1');
    raise exception 'FAIL: anon called class_plan_status';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
select 'all RLS tests passed' as result;

rollback;
