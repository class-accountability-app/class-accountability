-- 0056: sign-up open to any email address, behind a switch (the author's
-- choice of 2026-12-17).
--
-- Until now handle_new_user (0002, 0007, 0031) refused every address outside
-- andrew.ac.jp unless it was in private.allowed_test_emails. For now anyone
-- may sign up with any address; private.signup_settings.university_only
-- turns the old rule back on with one statement (SQL editor, project owner):
--
--   update private.signup_settings set university_only = true;   -- andrew.ac.jp only
--   update private.signup_settings set university_only = false;  -- any address
--
-- Accounts already made keep working either way (the trigger runs only on a
-- new auth.users row). The test list keeps its meaning in both modes: an
-- address on it is always allowed and its account is always a test account,
-- left out of the research figures (0020). Every other account counts in the
-- research figures, whatever its domain (the author's choice).
--
-- public.signup_university_only() tells the login screen which hint to show
-- and how to read a failed sign-up. It returns only this boolean.

create table private.signup_settings (
  id               boolean primary key default true check (id),
  university_only  boolean not null default false,
  updated_at       timestamptz not null default now()
);

alter table private.signup_settings enable row level security;
revoke all on private.signup_settings from public, anon, authenticated;

-- One row only: the primary key can only be true.
insert into private.signup_settings (id, university_only) values (true, false);

create or replace function private.signup_settings_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger signup_settings_touch
  before update on private.signup_settings
  for each row execute function private.signup_settings_touch();

-- No row (someone deleted it) means the strict rule: fail closed.
create or replace function public.signup_university_only()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select s.university_only from private.signup_settings s where s.id), true);
$$;

revoke all on function public.signup_university_only() from public;
grant execute on function public.signup_university_only() to anon, authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  allowed_domain text := 'andrew.ac.jp';
  is_test boolean := exists (select 1 from private.allowed_test_emails t where t.email = lower(new.email));
begin
  if public.signup_university_only()
     and lower(split_part(new.email, '@', 2)) <> allowed_domain
     and not is_test then
    raise exception 'Signup is limited to % email addresses.', allowed_domain
      using errcode = 'check_violation';
  end if;

  insert into public.profiles (id, display_name)
  values (new.id, left(split_part(new.email, '@', 1), 20));

  if is_test then
    insert into private.research_excluded_users (user_id, reason)
    values (new.id, 'test')
    on conflict (user_id) do nothing;
  end if;
  return new;
end;
$$;
