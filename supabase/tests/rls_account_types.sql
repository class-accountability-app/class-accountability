-- =============================================================================
-- rls_account_types.sql — tests for 0072 (an account is a student or a teacher)
-- =============================================================================
-- ONE transaction that ends in ROLLBACK, like the other files here.
-- Success is the final row: result = 'all RLS tests passed'.
--
--   S  — answers 「学生」
--   T  — answers 「先生」, runs class K
--   N  — answers nothing, joins class K by its link
--   P  — answers nothing, joins class K by a team's code
--   O  — an account from before 0072: a teacher who also studies in class K
-- =============================================================================

begin;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000072a1', 'rls-test-ats@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000072a2', 'rls-test-att@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000072a3', 'rls-test-atn@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000072a4', 'rls-test-atp@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000072a5', 'rls-test-ato@andrew.ac.jp', 'authenticated', 'authenticated');

do $$
begin
  if exists (select 1 from public.profiles
             where id::text like '00000000-0000-4000-8000-0000000072a%' and (is_student or can_create_classes)) then
    raise exception 'FAIL: a new account should have no type yet';
  end if;
end $$;

-- =============================================================================
-- Logged out: may not call it
-- =============================================================================
set local role anon;
do $$
begin
  perform public.register_as_student();
  raise exception 'FAIL: anon should not call register_as_student()';
exception when insufficient_privilege then null;
end $$;
reset role;

-- =============================================================================
-- T: becomes a teacher, then can't be a student
-- =============================================================================
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000072a2","role":"authenticated"}', true);
set local role authenticated;
select public.become_organizer();
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-0000000072c1', 'RLS test class at', 'U', '2026', '00000000-0000-4000-8000-0000000072a2');

do $$
begin
  begin
    perform public.register_as_student();
    raise exception 'FAIL: a teacher registered as a student';
  exception when sqlstate 'SP028' then null;
  end;
  begin
    update public.profiles set is_student = true where id = '00000000-0000-4000-8000-0000000072a2';
    raise exception 'FAIL: is_student was set directly';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

select set_config('rls_test.k_code',
  (select join_code from public.classes where id = '00000000-0000-4000-8000-0000000072c1'), true);

-- =============================================================================
-- S: answers 「学生」 (twice is fine), then can't be a teacher
-- =============================================================================
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000072a1","role":"authenticated"}', true);
set local role authenticated;
select public.register_as_student();
select public.register_as_student();

do $$
begin
  begin
    perform public.become_organizer();
    raise exception 'FAIL: a student became a teacher';
  exception when sqlstate 'SP029' then null;
  end;
  begin
    update public.profiles set is_student = false where id = '00000000-0000-4000-8000-0000000072a1';
    raise exception 'FAIL: is_student was cleared directly';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.classes (name, university, term, created_by) values
      ('RLS test class at2', 'U', '2026', '00000000-0000-4000-8000-0000000072a1');
    raise exception 'FAIL: a student created a class';
  exception when insufficient_privilege then null;
  end;
end $$;

-- S joins K and starts a team there, as before.
select public.join_class_by_code(current_setting('rls_test.k_code'));
select set_config('rls_test.pod', public.create_pod('00000000-0000-4000-8000-0000000072c1')::text, true);
reset role;

do $$
begin
  if not exists (select 1 from public.profiles
                 where id = '00000000-0000-4000-8000-0000000072a1' and is_student and not can_create_classes
                   and organizer_since is null) then
    raise exception 'FAIL: S should be a student and nothing else';
  end if;
end $$;

select set_config('rls_test.pod_code', (
  select code from public.pod_join_codes where pod_id = current_setting('rls_test.pod')::uuid), true);

-- =============================================================================
-- N and P: joining a class makes them students
-- =============================================================================
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000072a3","role":"authenticated"}', true);
set local role authenticated;
select public.join_class_by_code(current_setting('rls_test.k_code'));
do $$
begin
  perform public.become_organizer();
  raise exception 'FAIL: N became a teacher after joining a class';
exception when sqlstate 'SP029' then null;
end $$;
reset role;

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000072a4","role":"authenticated"}', true);
set local role authenticated;
select public.join_pod_by_code(current_setting('rls_test.pod_code'));
reset role;

do $$
begin
  if (select count(*) from public.profiles
      where id in ('00000000-0000-4000-8000-0000000072a3', '00000000-0000-4000-8000-0000000072a4') and is_student) <> 2 then
    raise exception 'FAIL: joining a class should make a student';
  end if;
end $$;

-- =============================================================================
-- Another teacher can't join K as a student, by either code
-- =============================================================================
-- O, before it plays an account from before 0072 further down.
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000072a5","role":"authenticated"}', true);
set local role authenticated;
select public.become_organizer();
do $$
begin
  begin
    perform public.join_class_by_code(current_setting('rls_test.k_code'));
    raise exception 'FAIL: a teacher joined a class as a student';
  exception when sqlstate 'SP028' then null;
  end;
  begin
    perform public.join_pod_by_code(current_setting('rls_test.pod_code'));
    raise exception 'FAIL: a teacher joined a team';
  exception when sqlstate 'SP028' then null;
  end;
end $$;
reset role;

do $$
begin
  if exists (select 1 from public.class_memberships
             where user_id = '00000000-0000-4000-8000-0000000072a5')
     or exists (select 1 from public.pairing_members where user_id = '00000000-0000-4000-8000-0000000072a5') then
    raise exception 'FAIL: a refused join left something behind';
  end if;

  -- Never both, whoever writes it.
  begin
    update public.profiles set is_student = true where id = '00000000-0000-4000-8000-0000000072a5';
    raise exception 'FAIL: an account became both';
  exception when check_violation then null;
  end;
end $$;

-- =============================================================================
-- O as an account from before 0072: keeps the class it studies in
-- =============================================================================
update public.profiles set can_create_classes = false, is_student = true
where id = '00000000-0000-4000-8000-0000000072a5';
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000072a5', '00000000-0000-4000-8000-0000000072c1', 'student');
update public.profiles set can_create_classes = true, is_student = false
where id = '00000000-0000-4000-8000-0000000072a5';

set local role authenticated;
do $$
begin
  if public.join_class_by_code(current_setting('rls_test.k_code')) is distinct from '00000000-0000-4000-8000-0000000072c1'::uuid then
    raise exception 'FAIL: O should still open the class they are in';
  end if;
  perform public.join_pod_by_code(current_setting('rls_test.pod_code'));
  if not public.is_pod_member(current_setting('rls_test.pod')::uuid) then
    raise exception 'FAIL: O should still be able to join a team in that class';
  end if;
end $$;
reset role;

select 'all RLS tests passed' as result;

rollback;
