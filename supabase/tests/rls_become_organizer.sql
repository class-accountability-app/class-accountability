-- =============================================================================
-- rls_become_organizer.sql — tests for 0059 (teachers sign themselves up)
-- Who may not (a student) is in rls_account_types.sql (0072).
-- =============================================================================
-- ONE transaction that ends in ROLLBACK, like the other files here.
-- Success is the final row: result = 'all RLS tests passed'.
-- =============================================================================

begin;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000059a1', 'rls-test-bo1@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000059a2', 'rls-test-bo2@andrew.ac.jp', 'authenticated', 'authenticated');

-- New accounts start as students.
do $$
begin
  if exists (select 1 from public.profiles
             where id in ('00000000-0000-4000-8000-0000000059a1', '00000000-0000-4000-8000-0000000059a2')
               and (can_create_classes or organizer_since is not null)) then
    raise exception 'FAIL: a new account should not be able to create classes';
  end if;
end $$;

-- =============================================================================
-- Logged out: may not call it
-- =============================================================================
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

-- =============================================================================
-- Student 1: can't create a class yet, can't set the column directly
-- =============================================================================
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

-- Becomes a teacher.
select public.become_organizer();

-- Then creates a class and is its organizer.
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
  -- 0057: their first class this term takes their free class.
  if not exists (select 1 from public.class_plans
                 where class_id = '00000000-0000-4000-8000-0000000059c1' and kind = 'free') then
    raise exception 'FAIL: a self-made teacher''s first class should use their free class';
  end if;
  -- Only student 1 changed.
  if exists (select 1 from public.profiles
             where id = '00000000-0000-4000-8000-0000000059a2' and (can_create_classes or organizer_since is not null)) then
    raise exception 'FAIL: become_organizer() should change only the caller';
  end if;
end $$;

-- Calling it again keeps the first time.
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

-- A signed-in request without a user id is refused.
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

select 'all RLS tests passed' as result;

rollback;
