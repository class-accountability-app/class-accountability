-- =============================================================================
-- rls_open_signup.sql — tests for 0056 (sign-up open to any address, with a switch)
-- =============================================================================
-- ONE transaction that ends in ROLLBACK, like the other files here.
-- Success is the final row: result = 'all RLS tests passed'.
--
-- Runs as the SQL editor's owner role, which may insert into auth.users and
-- flip the switch; the switch's change is rolled back with everything else.
-- =============================================================================

begin;

-- Starts open.
do $$
begin
  if (select university_only from private.signup_settings) is distinct from false then
    raise exception 'FAIL: sign-up should start open to any address';
  end if;
  if public.signup_university_only() then
    raise exception 'FAIL: signup_university_only() should be false while open';
  end if;
end $$;

-- =============================================================================
-- Open: any address signs up, gets a profile and counts in research
-- =============================================================================
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000056a1', 'rls-test-os1@example.com', 'authenticated', 'authenticated');

do $$
begin
  if not exists (select 1 from public.profiles where id = '00000000-0000-4000-8000-0000000056a1') then
    raise exception 'FAIL: an outside address should get a profile while sign-up is open';
  end if;
  if exists (select 1 from private.research_excluded_users where user_id = '00000000-0000-4000-8000-0000000056a1') then
    raise exception 'FAIL: an outside address should count in research (not excluded)';
  end if;
end $$;

-- =============================================================================
-- University only: other addresses are refused again
-- =============================================================================
update private.signup_settings set university_only = true;

do $$
begin
  if not public.signup_university_only() then
    raise exception 'FAIL: signup_university_only() should follow the switch';
  end if;
  begin
    insert into auth.users (id, email, aud, role) values
      ('00000000-0000-4000-8000-0000000056a2', 'rls-test-os2@example.com', 'authenticated', 'authenticated');
    raise exception 'FAIL: an outside address should be refused while university_only is on';
  exception when check_violation then
    null;
  end;
end $$;

-- A university address still signs up.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000056a3', 'rls-test-os3@andrew.ac.jp', 'authenticated', 'authenticated');

-- A test-list address still signs up, as a test account.
insert into private.allowed_test_emails (email) values ('rls-test-os4@example.com');
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000056a4', 'rls-test-os4@example.com', 'authenticated', 'authenticated');

do $$
begin
  if not exists (select 1 from public.profiles where id = '00000000-0000-4000-8000-0000000056a3') then
    raise exception 'FAIL: a university address should still sign up';
  end if;
  if not exists (select 1 from private.research_excluded_users
                 where user_id = '00000000-0000-4000-8000-0000000056a4' and reason = 'test') then
    raise exception 'FAIL: a test-list account should be excluded from research as a test';
  end if;
end $$;

-- The account made while open keeps its profile after the switch.
do $$
begin
  if not exists (select 1 from public.profiles where id = '00000000-0000-4000-8000-0000000056a1') then
    raise exception 'FAIL: an existing account should not be touched by the switch';
  end if;
end $$;

-- Only one settings row can exist.
do $$
begin
  begin
    insert into private.signup_settings (id, university_only) values (false, true);
    raise exception 'FAIL: a second settings row should be refused';
  exception when check_violation then
    null;
  end;
end $$;

-- =============================================================================
-- Signed in and logged out: read the boolean, never the table
-- =============================================================================
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000056a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if not public.signup_university_only() then
    raise exception 'FAIL: authenticated should read the switch';
  end if;
  begin
    perform 1 from private.signup_settings;
    raise exception 'FAIL: authenticated should not read private.signup_settings';
  exception when insufficient_privilege then
    null;
  end;
  begin
    update private.signup_settings set university_only = false;
    raise exception 'FAIL: authenticated should not flip the switch';
  exception when insufficient_privilege then
    null;
  end;
end $$;
reset role;

select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
do $$
begin
  if not public.signup_university_only() then
    raise exception 'FAIL: anon should read the switch';
  end if;
  begin
    update private.signup_settings set university_only = false;
    raise exception 'FAIL: anon should not flip the switch';
  exception when insufficient_privilege then
    null;
  end;
end $$;
reset role;

select 'all RLS tests passed' as result;

rollback;
