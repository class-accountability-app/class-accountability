-- =============================================================================
-- rls_new_class_code.sql — 0065: a new code for a class
-- =============================================================================
-- Run as one script. ONE transaction, rolled back at the end.
-- Class C: organizer T, students A and B in one team, R (removed by T).
-- Class D: organizer O, one team; its codes must never change.
-- X is in no class.
-- =============================================================================
begin;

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

-- 1. Only the class's organizer.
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

-- 2. T removes R, then makes a new code.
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

-- 3. R knows both old codes; neither lets them back in.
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

-- 4. A teammate reads the team's new code, and the new codes work.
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
select 'all RLS tests passed' as result;
rollback;
