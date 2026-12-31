-- =============================================================================
-- dry72.sql — dry run of 0072 with its tests
-- =============================================================================
-- Paste this whole file into the Supabase dashboard's SQL editor and run it.
-- It is ONE transaction that ends in ROLLBACK: nothing is kept. Success is the
-- final row: result = 'dry run passed: 0072 with 3 tests'. A failure shows
-- 'FAIL: ...' instead.
-- Made from the migration, a check of the accounts that are already there, and
-- rls_account_types, rls_become_organizer and rls_class_link_pods (without
-- their own begin/rollback, comment lines left out; each is rolled back to a
-- savepoint). Regenerate it if any of those files change.
-- =============================================================================
begin;
set local lock_timeout = '10s';
alter table public.profiles
  add column is_student boolean not null default false;

update public.profiles p
   set is_student = true
 where not p.can_create_classes
   and exists (select 1 from public.class_memberships m where m.user_id = p.id and m.role = 'student');

alter table public.profiles
  add constraint profiles_one_type check (not (is_student and can_create_classes));

create or replace function public.register_as_student()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  teacher boolean;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  select p.can_create_classes into teacher
  from public.profiles p where p.id = auth.uid() for no key update;
  if teacher then
    raise exception 'this is a teacher account' using errcode = 'SP028';
  end if;

  update public.profiles p set is_student = true
   where p.id = auth.uid() and not p.is_student;
end;
$$;

revoke all on function public.register_as_student() from public, anon;
grant execute on function public.register_as_student() to authenticated;

create or replace function public.become_organizer()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  student boolean;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  select p.is_student into student
  from public.profiles p where p.id = auth.uid() for no key update;
  if student then
    raise exception 'this is a student account' using errcode = 'SP029';
  end if;

  update public.profiles p
     set can_create_classes = true,
         organizer_since = coalesce(p.organizer_since, now())
   where p.id = auth.uid()
     and not p.can_create_classes;
end;
$$;

create or replace function private.join_as_student_only()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  teacher boolean;
begin
  if exists (
    select 1 from public.class_memberships m where m.class_id = new.class_id and m.user_id = new.user_id
  ) then
    return new;
  end if;

  select p.can_create_classes into teacher
  from public.profiles p where p.id = new.user_id for no key update;
  if teacher then
    raise exception 'teachers do not join classes as students' using errcode = 'SP028';
  end if;

  update public.profiles p set is_student = true
   where p.id = new.user_id and not p.is_student;
  return new;
end;
$$;

revoke execute on function private.join_as_student_only() from public, anon, authenticated;

create trigger class_memberships_student_only
  before insert on public.class_memberships
  for each row when (new.role = 'student')
  execute function private.join_as_student_only();
do $$
begin
  if exists (select 1 from public.profiles p
             where p.is_student <> (not p.can_create_classes and exists (
               select 1 from public.class_memberships m where m.user_id = p.id and m.role = 'student'))) then
    raise exception 'FAIL: an account from before 0072 has the wrong type';
  end if;
end $$;
savepoint one_test;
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

set local role anon;
do $$
begin
  perform public.register_as_student();
  raise exception 'FAIL: anon should not call register_as_student()';
exception when insufficient_privilege then null;
end $$;
reset role;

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

  begin
    update public.profiles set is_student = true where id = '00000000-0000-4000-8000-0000000072a5';
    raise exception 'FAIL: an account became both';
  exception when check_violation then null;
  end;
end $$;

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
rollback to savepoint one_test;
savepoint one_test;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000059a1', 'rls-test-bo1@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000059a2', 'rls-test-bo2@andrew.ac.jp', 'authenticated', 'authenticated');

do $$
begin
  if exists (select 1 from public.profiles
             where id in ('00000000-0000-4000-8000-0000000059a1', '00000000-0000-4000-8000-0000000059a2')
               and (can_create_classes or organizer_since is not null)) then
    raise exception 'FAIL: a new account should not be able to create classes';
  end if;
end $$;

set local role anon;
do $$
begin
  begin
    perform public.become_organizer();
    raise exception 'FAIL: anon should not call become_organizer()';
  exception when insufficient_privilege then
    null;
  end;
end $$;
reset role;

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000059a1","role":"authenticated"}', true);
set local role authenticated;

do $$
begin
  begin
    insert into public.classes (id, name, university, term, created_by) values
      ('00000000-0000-4000-8000-0000000059c1', 'RLS test class bo', 'U', '2026', '00000000-0000-4000-8000-0000000059a1');
    raise exception 'FAIL: a student should not create a class before become_organizer()';
  exception when insufficient_privilege then
    null;
  end;
  begin
    update public.profiles set can_create_classes = true where id = '00000000-0000-4000-8000-0000000059a1';
    raise exception 'FAIL: a student should not set can_create_classes directly';
  exception when insufficient_privilege then
    null;
  end;
  begin
    update public.profiles set organizer_since = now() where id = '00000000-0000-4000-8000-0000000059a1';
    raise exception 'FAIL: a student should not set organizer_since directly';
  exception when insufficient_privilege then
    null;
  end;
end $$;

select public.become_organizer();

insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-0000000059c1', 'RLS test class bo', 'U', '2026', '00000000-0000-4000-8000-0000000059a1');

reset role;

do $$
declare
  first_since timestamptz;
begin
  select organizer_since into first_since from public.profiles where id = '00000000-0000-4000-8000-0000000059a1';
  if first_since is null then
    raise exception 'FAIL: become_organizer() should stamp organizer_since';
  end if;
  if not exists (select 1 from public.class_memberships
                 where class_id = '00000000-0000-4000-8000-0000000059c1'
                   and user_id = '00000000-0000-4000-8000-0000000059a1' and role = 'organizer') then
    raise exception 'FAIL: the new teacher should be the organizer of their class';
  end if;
  if not exists (select 1 from public.class_plans
                 where class_id = '00000000-0000-4000-8000-0000000059c1' and kind = 'free') then
    raise exception 'FAIL: a self-made teacher''s first class should use their free class';
  end if;
  if exists (select 1 from public.profiles
             where id = '00000000-0000-4000-8000-0000000059a2' and (can_create_classes or organizer_since is not null)) then
    raise exception 'FAIL: become_organizer() should change only the caller';
  end if;
end $$;

update public.profiles set organizer_since = '2026-01-01T00:00:00Z' where id = '00000000-0000-4000-8000-0000000059a1';
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000059a1","role":"authenticated"}', true);
set local role authenticated;
select public.become_organizer();
reset role;

do $$
begin
  if (select organizer_since from public.profiles where id = '00000000-0000-4000-8000-0000000059a1')
     <> '2026-01-01T00:00:00Z'::timestamptz then
    raise exception 'FAIL: a second become_organizer() should not move organizer_since';
  end if;
end $$;

select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    perform public.become_organizer();
    raise exception 'FAIL: become_organizer() without a user should be refused';
  exception when insufficient_privilege then
    null;
  end;
end $$;
reset role;
rollback to savepoint one_test;
savepoint one_test;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000000a1', 'rls-test-a@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000b2', 'rls-test-b@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000c3', 'rls-test-c@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000d4', 'rls-test-d@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000e5', 'rls-test-e@andrew.ac.jp', 'authenticated', 'authenticated');

insert into public.classes (id, name, university, term, created_by, join_code) values
  ('00000000-0000-4000-8000-00000000c1a5', 'RLS test class', 'Test', 'test',
   '00000000-0000-4000-8000-0000000000a1', 'AAAAAAAA');

insert into public.class_memberships (user_id, class_id) values
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-00000000c1a5'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-00000000c1a5'),
  ('00000000-0000-4000-8000-0000000000c3', '00000000-0000-4000-8000-00000000c1a5'),
  ('00000000-0000-4000-8000-0000000000e5', '00000000-0000-4000-8000-00000000c1a5');

insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-00000000c1a5'),
  ('00000000-0000-4000-8000-0000000000f2', '00000000-0000-4000-8000-00000000c1a5');

insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000a1'),
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000b2'),
  ('00000000-0000-4000-8000-0000000000f2', '00000000-0000-4000-8000-0000000000e5');

do $$
declare
  code text := (select join_code from public.classes
                where id = '00000000-0000-4000-8000-00000000c1a5');
begin
  if code = 'AAAAAAAA' or code !~ '^[A-HJKMNP-Z2-9]{8}$' then
    raise exception 'FAIL: the insert trigger did not pick a join code (got %)', code;
  end if;
  if exists (select 1 from public.classes where join_code is null) then
    raise exception 'FAIL: a class has no join code';
  end if;

  begin
    insert into public.pairing_members (pairing_id, user_id) values
      ('00000000-0000-4000-8000-0000000000f2', '00000000-0000-4000-8000-0000000000a1');
    raise exception 'FAIL: A was added to a second pod in the same class';
  exception when sqlstate 'SP002' then null;
  end;
end $$;

update public.profiles set can_create_classes = true, is_student = false
where id = '00000000-0000-4000-8000-0000000000c3';

select set_config('rls_test.k_code',
  (select join_code from public.classes where id = '00000000-0000-4000-8000-00000000c1a5'), true);

create policy "rls test: update classes" on public.classes
  for update to authenticated using (true) with check (true);

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000000c3","role":"authenticated"}', true);
set local role authenticated;

do $$
declare
  k constant uuid := '00000000-0000-4000-8000-00000000c1a5';
  p1 constant uuid := '00000000-0000-4000-8000-0000000000f1';
  code text := (select join_code from public.classes where id = k);
  r record;
  n integer;
  new_pod uuid;
  other_class uuid;
begin

  select * into r from public.class_by_join_code(code);
  if r.id is distinct from k or r.member_count <> 4 or not r.is_member then
    raise exception 'FAIL: lookup by code for a member returned %', r;
  end if;

  select * into r from public.class_by_join_code(
    ' ' || lower(substr(code, 1, 4)) || '-' || lower(substr(code, 5)) || ' ');
  if r.id is distinct from k then
    raise exception 'FAIL: lookup ignored case/hyphen normalisation';
  end if;

  if exists (select 1 from public.class_by_join_code('ZZZZZZZZ') where id = k)
     or (select count(*) from public.class_by_join_code('not-a-code')) <> 0 then
    raise exception 'FAIL: an invalid code found a class';
  end if;

  insert into public.classes (name, university, term, created_by, join_code)
  values ('RLS test class 2', 'Test', 'test', '00000000-0000-4000-8000-0000000000c3', 'BBBBBBBB')
  returning id into other_class;
  if (select join_code from public.classes where id = other_class) = 'BBBBBBBB' then
    raise exception 'FAIL: a client chose its own join code';
  end if;

  begin
    update public.classes set join_code = 'CCCCCCCC' where id = k;
    raise exception 'FAIL: a client changed join_code';
  exception when insufficient_privilege then null;
  end;
  if (select join_code from public.classes where id = k) <> code then
    raise exception 'FAIL: join_code changed';
  end if;

  update public.classes set term = 'test 2' where id = k;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: the join_code guard blocked an unrelated update'; end if;

  begin
    insert into public.pairing_members (pairing_id, user_id)
    values (p1, '00000000-0000-4000-8000-0000000000c3');
    raise exception 'FAIL: C inserted themselves into a pod directly';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.pairings (class_id) values (k);
    raise exception 'FAIL: C created a pod row directly';
  exception when insufficient_privilege then null;
  end;

  new_pod := public.create_pod(k);
  if (select count(*) from public.pairing_members where pairing_id = new_pod) <> 1 then
    raise exception 'FAIL: create_pod did not add C to the new pod';
  end if;

  begin
    perform public.create_pod(k);
    raise exception 'FAIL: C created a second pod in the same class';
  exception when sqlstate 'SP002' then null;
  end;

  if (select count(*) from public.pairings where class_id = k) <> 3 then
    raise exception 'FAIL: a refused create_pod left a pod behind';
  end if;
end $$;

reset role;

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;

insert into public.pod_invitations (pod_id, class_id, inviter_id, invitee_id, kind) values
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-00000000c1a5',
   '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000e5', 'invite');

reset role;

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000000e5","role":"authenticated"}', true);
set local role authenticated;

do $$
declare
  inv uuid := (select id from public.pod_invitations
               where invitee_id = '00000000-0000-4000-8000-0000000000e5' and status = 'pending');
begin
  begin
    perform public.accept_pod_invitation(inv);
    raise exception 'FAIL: E accepted an invite into a second pod';
  exception when sqlstate 'SP002' then null;
  end;

  if exists (select 1 from public.pairing_members
             where pairing_id = '00000000-0000-4000-8000-0000000000f1'
               and user_id = '00000000-0000-4000-8000-0000000000e5') then
    raise exception 'FAIL: E ended up in P1';
  end if;
  if (select status from public.pod_invitations where id = inv) <> 'pending' then
    raise exception 'FAIL: a refused accept still changed the invitation';
  end if;

  update public.pod_invitations set status = 'declined' where id = inv;

  insert into public.pod_invitations (pod_id, class_id, inviter_id, invitee_id, kind) values
    ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-00000000c1a5',
     '00000000-0000-4000-8000-0000000000e5', '00000000-0000-4000-8000-0000000000e5', 'request');
end $$;

reset role;

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;

do $$
declare
  req uuid := (select id from public.pod_invitations
               where kind = 'request' and invitee_id = '00000000-0000-4000-8000-0000000000e5');
begin
  begin
    perform public.accept_pod_invitation(req);
    raise exception 'FAIL: A approved a request from someone already in another pod';
  exception when sqlstate 'SP002' then null;
  end;
  update public.pod_invitations set status = 'declined' where id = req;

  insert into public.pod_invitations (pod_id, class_id, inviter_id, invitee_id, kind) values
    ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-00000000c1a5',
     '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000e5', 'invite');

  begin
    insert into public.pod_invitations (pod_id, class_id, inviter_id, invitee_id, kind) values
      ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-00000000c1a5',
       '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000e5', 'invite');
    raise exception 'FAIL: two pending invitations for the same person and pod';
  exception when unique_violation then null;
  end;
end $$;

reset role;

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000000e5","role":"authenticated"}', true);
set local role authenticated;

do $$
declare
  n integer;
begin
  update public.pod_invitations set status = 'declined'
  where invitee_id = '00000000-0000-4000-8000-0000000000e5'
    and kind = 'invite' and status = 'pending';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: E could not decline a second invite to the same pod'; end if;
end $$;

reset role;

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000000d4","role":"authenticated"}', true);
set local role authenticated;

do $$
declare
  k constant uuid := '00000000-0000-4000-8000-00000000c1a5';
  r record;
begin
  select * into r from public.class_by_join_code(current_setting('rls_test.k_code'));
  if r.id is distinct from k or r.is_member or r.member_count <> 4 then
    raise exception 'FAIL: lookup for a non-member returned %', r;
  end if;

  if exists (select 1 from public.class_memberships where class_id = k) then
    raise exception 'FAIL: D can read the class''s memberships';
  end if;

  begin
    perform public.create_pod(k);
    raise exception 'FAIL: D created a pod in a class they are not in';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;

select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;

do $$
begin
  begin
    perform public.class_by_join_code('AAAAAAAA');
    raise exception 'FAIL: anon can look up a class by code';
  exception when insufficient_privilege then null;
  end;

  begin
    perform public.create_pod('00000000-0000-4000-8000-00000000c1a5');
    raise exception 'FAIL: anon can call create_pod';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
rollback to savepoint one_test;
select 'dry run passed: 0072 with 3 tests' as result;
rollback;
