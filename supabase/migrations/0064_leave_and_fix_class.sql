-- =============================================================================
-- 0064_leave_and_fix_class.sql — leaving a class, and fixing or closing one
-- =============================================================================
-- Until now a class was for ever: a student who joined the wrong one could not
-- leave, a teacher could not correct its name, take a student out or end it,
-- and a teacher with students could not delete their own account (SP004).
--
-- - leave_class(class): a student leaves, and with it their team there (as
--   with leave_pod, 0016: their tasks become unassigned, the numbers stay, a
--   team left empty goes with its projects). They can join again by code.
-- - organizer_remove_student(class, student): the same, done by the class's
--   organizer. It doesn't ban anyone: whoever has the code can join again.
-- - update_class(class, name, university, term): the organizer corrects them.
-- - set_class_closed(class, closed): classes.closed_at. While a class is
--   closed nobody new joins (SP023, a trigger on class_memberships, so every
--   way in is covered) and the automatic reminders stop (a trigger on
--   push_events). Everything else keeps working: students still read and use
--   their boards. The organizer can reopen it.
-- - delete_class(class): the organizer, only while the class has no students
--   and no paid plan (SP024). Students' work is never deleted by a teacher.
-- - delete_my_account(): a teacher is refused only while a class that is still
--   OPEN has students. Closed classes stay with their students, without an
--   organizer; such a class goes when its last student does.
--
-- Standalone: needs nothing after 0057. There is still no UPDATE or DELETE
-- policy on classes: these functions are the only way.
-- Test: supabase/tests/rls_leave_and_fix_class.sql.
-- =============================================================================

-- 1. CLOSED CLASSES -----------------------------------------------------------

-- Null = open. Class members can read it, like the rest of the class's row.
alter table public.classes add column closed_at timestamptz;

create or replace function private.refuse_closed_class()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role = 'student'
     and exists (select 1 from public.classes c where c.id = new.class_id and c.closed_at is not null)
     and not exists (
       select 1 from public.class_memberships m where m.class_id = new.class_id and m.user_id = new.user_id
     ) then
    raise exception 'this class is closed' using errcode = 'SP023';
  end if;
  return new;
end;
$$;

revoke execute on function private.refuse_closed_class() from public, anon, authenticated;

create trigger class_memberships_refuse_closed
  before insert on public.class_memberships
  for each row execute function private.refuse_closed_class();

-- The reminders nobody asked for stop. What a person set off themselves still
-- arrives: an announcement, a new poll, a meeting the team fixed.
create or replace function private.skip_closed_class_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind in ('task_stalled', 'task_due_soon', 'checkin_due', 'weekly_digest', 'team_inactive')
     and exists (
       select 1
       from public.classes c
       where c.closed_at is not null
         and c.id = coalesce(
           new.class_id,
           (select p.class_id
            from public.projects pr
            join public.pairings p on p.id = pr.pairing_id
            where pr.id = coalesce(
              new.project_id,
              (select t.project_id from public.project_tasks t where t.id = new.task_id)
            ))
         )
     ) then
    return null;
  end if;
  return new;
end;
$$;

revoke execute on function private.skip_closed_class_push() from public, anon, authenticated;

create trigger push_events_skip_closed_class
  before insert on public.push_events
  for each row execute function private.skip_closed_class_push();

-- 2. LEAVING --------------------------------------------------------------------

-- Takes a student out of the class and of their team there. No permission
-- check: the two public functions below check. Not a student: SP003.
create or replace function private.remove_student(p_class uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform private.place_student(p_class, p_user, null);

  delete from pod_invitations
  where class_id = p_class and status = 'pending' and (invitee_id = p_user or inviter_id = p_user);

  delete from class_memberships where class_id = p_class and user_id = p_user and role = 'student';

  -- A closed class whose organizer deleted their account goes with its last
  -- student. The lock makes two last students leaving at once take turns.
  if not exists (select 1 from class_memberships where class_id = p_class and role = 'organizer') then
    perform 1 from classes where id = p_class for update;
    delete from classes c
    where c.id = p_class
      and not exists (select 1 from class_memberships m where m.class_id = c.id);
  end if;
end;
$$;

revoke execute on function private.remove_student(uuid, uuid) from public, anon, authenticated;

create or replace function public.leave_class(p_class uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  perform private.remove_student(p_class, auth.uid());
end;
$$;

create or replace function public.organizer_remove_student(p_class uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_class_organizer(p_class) then
    raise exception 'only the class organizer can remove students' using errcode = '42501';
  end if;
  perform private.remove_student(p_class, p_user);
end;
$$;

-- 3. FIXING, CLOSING, DELETING ----------------------------------------------------

create or replace function public.update_class(p_class uuid, p_name text, p_university text, p_term text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v text;
begin
  if not public.is_class_organizer(p_class) then
    raise exception 'only the class organizer can change the class' using errcode = '42501';
  end if;
  foreach v in array array[p_name, p_university, p_term] loop
    if v is null or btrim(v) = '' or char_length(btrim(v)) > 100 or v ~ '[[:cntrl:]]' then
      raise exception 'class details need 1 to 100 characters' using errcode = '23514';
    end if;
  end loop;
  update classes
  set name = btrim(p_name), university = btrim(p_university), term = btrim(p_term)
  where id = p_class;
end;
$$;

create or replace function public.set_class_closed(p_class uuid, p_closed boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_class_organizer(p_class) then
    raise exception 'only the class organizer can close the class' using errcode = '42501';
  end if;
  -- Closing twice keeps the first day.
  update classes
  set closed_at = case when p_closed then coalesce(closed_at, now()) end
  where id = p_class;
end;
$$;

create or replace function public.delete_class(p_class uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_class_organizer(p_class) then
    raise exception 'only the class organizer can delete the class' using errcode = '42501';
  end if;
  -- Nobody can join between the check and the delete (a new membership's
  -- foreign key check needs KEY SHARE on this row).
  perform 1 from classes where id = p_class for update;
  if exists (select 1 from class_memberships where class_id = p_class and role = 'student')
     or exists (select 1 from class_plans where class_id = p_class and kind in ('paid', 'invoice')) then
    raise exception 'a class with students or a paid plan cannot be deleted' using errcode = 'SP024';
  end if;
  delete from classes where id = p_class;
end;
$$;

revoke execute on function public.leave_class(uuid), public.organizer_remove_student(uuid, uuid),
  public.update_class(uuid, text, text, text), public.set_class_closed(uuid, boolean),
  public.delete_class(uuid) from public, anon;
grant execute on function public.leave_class(uuid), public.organizer_remove_student(uuid, uuid),
  public.update_class(uuid, text, text, text), public.set_class_closed(uuid, boolean),
  public.delete_class(uuid) to authenticated;

-- 4. DELETING AN ACCOUNT ------------------------------------------------------------

-- 0017's function; what is new is marked 0064.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me constant uuid := auth.uid();
  my_pods uuid[];
  my_classes uuid[];
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  -- Lock the classes I organize first, so nobody can join one (the new
  -- membership's FK check needs KEY SHARE) between the check and the delete.
  perform 1
  from classes c
  join class_memberships mine on mine.class_id = c.id
  where mine.user_id = me and mine.role = 'organizer'
  for update of c;

  -- 0064: only a class that is still open keeps its organizer here.
  if exists (
    select 1
    from class_memberships mine
    join classes c on c.id = mine.class_id and c.closed_at is null
    join class_memberships s on s.class_id = mine.class_id and s.role = 'student'
    where mine.user_id = me and mine.role = 'organizer'
  ) then
    raise exception 'organizer of an open class with students' using errcode = 'SP004';
  end if;

  -- My classes without students: nobody could manage them afterwards, so they
  -- go too. 0064: a closed class with students stays with them.
  delete from classes c
  using class_memberships mine
  where mine.class_id = c.id and mine.user_id = me and mine.role = 'organizer'
    and not exists (select 1 from class_memberships s where s.class_id = c.id and s.role = 'student');

  select coalesce(array_agg(class_id), '{}') into my_classes
  from class_memberships where user_id = me and role = 'student';

  select coalesce(array_agg(pairing_id), '{}') into my_pods
  from pairing_members where user_id = me;

  perform 1 from pairings where id = any (my_pods) order by id for update;

  -- Supabase Auth's login state has no foreign key to auth.users, so it
  -- doesn't cascade; delete my rows explicitly.
  delete from auth.flow_state where user_id = me;

  -- Everything that belongs to me cascades from here (profiles and onwards).
  delete from auth.users where id = me;

  -- Pods I was the last member of.
  delete from pairings p
  where p.id = any (my_pods)
    and not exists (select 1 from pairing_members pm where pm.pairing_id = p.id);

  -- 0064: classes without an organizer that I was the last student of.
  perform 1
  from classes c
  where c.id = any (my_classes)
    and not exists (select 1 from class_memberships m where m.class_id = c.id and m.role = 'organizer')
  order by c.id for update;
  delete from classes c
  where c.id = any (my_classes)
    and not exists (select 1 from class_memberships m where m.class_id = c.id);
end;
$$;

revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
