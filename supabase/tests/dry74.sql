-- =============================================================================
-- dry74.sql — dry run of 0074 with its tests
-- =============================================================================
-- Paste this whole file into the Supabase dashboard's SQL editor and run it.
-- It is ONE transaction that ends in ROLLBACK: nothing is kept. Success is the
-- final row: result = 'dry run passed: 0074 with 2 tests'. A failure shows
-- 'FAIL: ...' instead.
-- Made from the migration, rls_class_plans and rls_leave_and_fix_class
-- (without their own begin/rollback, comment lines left out). Regenerate it if
-- any of them changes.
-- =============================================================================
begin;
set local lock_timeout = '10s';
create function private.class_takes_students(p_class uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select c.closed_at is null and private.class_plan_now(c.id) is not null
  from public.classes c
  where c.id = p_class;
$$;
revoke execute on function private.class_takes_students(uuid) from public, anon, authenticated;

drop function public.class_by_join_code(text);

create function public.class_by_join_code(code text)
returns table (
  id uuid, name text, university text, term text, member_count bigint, is_member boolean, takes_students boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select c.id, c.name, c.university, c.term,
         (select count(*) from class_memberships cm
          where cm.class_id = c.id and cm.role = 'student'),
         exists (
           select 1 from class_memberships cm
           where cm.class_id = c.id and cm.user_id = auth.uid()
         ),
         private.class_takes_students(c.id)
  from classes c
  where c.join_code = upper(regexp_replace(class_by_join_code.code, '[\s-]', '', 'g'));
$$;
revoke execute on function public.class_by_join_code(text) from public, anon;
grant execute on function public.class_by_join_code(text) to authenticated;

drop function public.pod_by_join_code(text);

create function public.pod_by_join_code(code text)
returns table (
  pod_id uuid, class_id uuid, class_name text, member_count integer, is_member boolean, in_class boolean,
  team_limit integer, takes_students boolean
)
language sql
security definer
set search_path = public
stable
as $$
  select p.id, c.id, c.name,
         (select count(*)::integer from pairing_members pm where pm.pairing_id = p.id),
         exists (select 1 from pairing_members pm where pm.pairing_id = p.id and pm.user_id = auth.uid()),
         exists (select 1 from class_memberships cm where cm.class_id = c.id and cm.user_id = auth.uid()),
         c.team_size_limit::integer,
         private.class_takes_students(c.id)
  from pod_join_codes j
  join pairings p on p.id = j.pod_id and p.status = 'active'
  join classes c on c.id = p.class_id
  where auth.uid() is not null
    and j.code = upper(regexp_replace(pod_by_join_code.code, '[\s-]', '', 'g'));
$$;
revoke execute on function public.pod_by_join_code(text) from public, anon;
grant execute on function public.pod_by_join_code(text) to authenticated;
savepoint one_test;
insert into auth.users (id, email, aud, role)
select ('00000000-0000-4000-8000-0000000057' || lpad(to_hex(n), 2, '0'))::uuid,
       'rls-test-cp' || n || '@andrew.ac.jp', 'authenticated', 'authenticated'
from generate_series(1, 8) n;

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

do $$
begin
  if public.term_start(public.tokyo_today()) = date '2026-10-01' and exists (
    select 1 from public.classes c
    where c.created_at < (select min(created_at) from public.class_plans where kind = 'legacy') + interval '1 second'
      and c.name not like 'RLS test class %'
      and not exists (select 1 from public.class_plans cp where cp.class_id = c.id)
  ) then
    raise exception 'FAIL: a class from before 0057 has no plan';
  end if;
end $$;

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000005704","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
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
reset role;
rollback to savepoint one_test;
savepoint one_test;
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
rollback to savepoint one_test;
select 'dry run passed: 0074 with 2 tests' as result;
rollback;
