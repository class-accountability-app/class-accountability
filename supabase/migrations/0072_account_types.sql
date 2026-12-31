-- 0072: two types of account, student or teacher (the author's ask,
-- 2026-12-31). Needs 0059.
--
-- Until now 「Study Pods をどう使いますか？」 was only asked, never kept, so a
-- student could still register as a teacher, and a teacher join a class as a
-- student. Now an account is one or the other:
--   - teacher: profiles.can_create_classes (0015, 0059), as before;
--   - student: the new profiles.is_student;
--   - neither: it hasn't answered yet, and /welcome asks.
-- A CHECK refuses both at once, so the two can't disagree whatever writes them.
--
-- What makes an account a student: its answer on /welcome
-- (register_as_student()), or joining a class, whatever the way in (a trigger).
-- What makes it a teacher: become_organizer(), as before.
-- Clients still update only profiles.display_name (0011's column grant).
--
-- Accounts from before: a teacher stays a teacher, also one who studies in a
-- class; that membership stays and keeps working. Everyone else who is in a
-- class is a student.
--
-- Changing a type stays the owner's SQL, both columns in one statement:
--   update public.profiles set can_create_classes = true, is_student = false
--   where id = '<uuid>';
--
-- Tests: supabase/tests/rls_account_types.sql, rls_become_organizer.sql.

alter table public.profiles
  add column is_student boolean not null default false;

update public.profiles p
   set is_student = true
 where not p.can_create_classes
   and exists (select 1 from public.class_memberships m where m.user_id = p.id and m.role = 'student');

alter table public.profiles
  add constraint profiles_one_type check (not (is_student and can_create_classes));

-- 1. THE ANSWER 「学生」 ---------------------------------------------------------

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

  -- Locked, so this and become_organizer() can't both win.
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

-- 2. THE ANSWER 「先生」: 0059's function, not for students ------------------------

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

  -- Calling it again changes nothing (the first time is kept).
  update public.profiles p
     set can_create_classes = true,
         organizer_since = coalesce(p.organizer_since, now())
   where p.id = auth.uid()
     and not p.can_create_classes;
end;
$$;

-- 3. JOINING A CLASS MAKES A STUDENT, AND ISN'T FOR TEACHERS ------------------------

-- On the table, so it holds for every way in (a class code, a team code).
create or replace function private.join_as_student_only()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  teacher boolean;
begin
  -- Already in the class: "on conflict do nothing" adds nothing.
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
