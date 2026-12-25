-- 0059: teachers sign themselves up (the author's choice of 2026-12-19:
-- "anyone who says they teach").
--
-- Until now profiles.can_create_classes (0015) was set only by the project
-- owner's SQL. become_organizer() lets a signed-in account set it on ITSELF,
-- after the app's confirm step 「授業で使う（先生の方）」. Nothing else changes:
--   - clients still update only profiles.display_name (0011's column grant),
--     so this function is the only way in, and only for auth.uid();
--   - an organizer still sees only their own classes (0015, 0036, 0046);
--   - what a teacher gets for free is limited by 0057: one free class per
--     term, every other class needs a plan before new students can join.
-- That is why this migration refuses to run before 0057.
--
-- profiles.organizer_since records when an account turned this on (the
-- server's clock). Only this function and the owner's SQL write it; it is for
-- the owner's records, and the app never shows it. Accounts the owner turned
-- on by SQL before 0059 keep null.
--
-- Turning it off stays the owner's SQL (it would orphan the classes):
--   update public.profiles set can_create_classes = false where id = '<uuid>';
--
-- Test: supabase/tests/rls_become_organizer.sql.

do $$
begin
  if to_regclass('public.class_plans') is null then
    raise exception '0059 needs 0057 (class plans): apply 0057 first';
  end if;
end $$;

alter table public.profiles
  add column organizer_since timestamptz;

create or replace function public.become_organizer()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  -- Calling it again changes nothing (the first time is kept).
  update public.profiles p
     set can_create_classes = true,
         organizer_since = coalesce(p.organizer_since, now())
   where p.id = auth.uid()
     and not p.can_create_classes;
end;
$$;

revoke all on function public.become_organizer() from public, anon;
grant execute on function public.become_organizer() to authenticated;
