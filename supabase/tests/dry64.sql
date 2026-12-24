-- =============================================================================
-- dry64.sql — dry run of 0064 with tests
-- =============================================================================
-- Paste this whole file into the Supabase dashboard's SQL editor and run it.
-- It is ONE transaction that ends in ROLLBACK: nothing is kept. Success is the
-- final row: result = 'dry run passed: 0064 with 2 tests'. A failure
-- shows 'FAIL: ...' instead.
-- Made from the migration, rls_leave_and_fix_class and rls_db_hardening (each
-- without its own begin/rollback, comment lines left out, each rolled back to
-- a savepoint). Regenerate it if any of those files change.
-- =============================================================================
begin;
set local lock_timeout = '10s';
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
  perform 1
  from classes c
  join class_memberships mine on mine.class_id = c.id
  where mine.user_id = me and mine.role = 'organizer'
  for update of c;
  if exists (
    select 1
    from class_memberships mine
    join classes c on c.id = mine.class_id and c.closed_at is null
    join class_memberships s on s.class_id = mine.class_id and s.role = 'student'
    where mine.user_id = me and mine.role = 'organizer'
  ) then
    raise exception 'organizer of an open class with students' using errcode = 'SP004';
  end if;
  delete from classes c
  using class_memberships mine
  where mine.class_id = c.id and mine.user_id = me and mine.role = 'organizer'
    and not exists (select 1 from class_memberships s where s.class_id = c.id and s.role = 'student');
  select coalesce(array_agg(class_id), '{}') into my_classes
  from class_memberships where user_id = me and role = 'student';
  select coalesce(array_agg(pairing_id), '{}') into my_pods
  from pairing_members where user_id = me;
  perform 1 from pairings where id = any (my_pods) order by id for update;
  delete from auth.flow_state where user_id = me;
  delete from auth.users where id = me;
  delete from pairings p
  where p.id = any (my_pods)
    and not exists (select 1 from pairing_members pm where pm.pairing_id = p.id);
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
savepoint t;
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
rollback to savepoint t;
savepoint t;
do $$
declare
  missing text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into missing
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where (n.nspname, p.proname) in (
           ('public', 'keep_class_project_link'), ('public', 'keep_project_identity'),
           ('public', 'keep_task_progress_identity'), ('public', 'set_task_progress_time'),
           ('public', 'keep_task_source'), ('public', 'keep_meeting_vote_identity'),
           ('public', 'keep_project_status'), ('public', 'checkin_round_start'),
           ('private', 'teacher_view_since'))
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%');
  if missing is not null then
    raise exception 'FAIL: these functions have no fixed search_path: %', missing;
  end if;
  if (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where (n.nspname, p.proname) in (
           ('public', 'keep_class_project_link'), ('public', 'keep_project_identity'),
           ('public', 'keep_task_progress_identity'), ('public', 'set_task_progress_time'),
           ('public', 'keep_task_source'), ('public', 'keep_meeting_vote_identity'),
           ('public', 'keep_project_status'), ('public', 'checkin_round_start'),
           ('private', 'teacher_view_since'))) <> 9 then
    raise exception 'FAIL: expected the nine functions 0060 fixes';
  end if;
end $$;
do $$
declare
  bad text;
begin
  select string_agg(tablename || ': ' || policyname, '; ') into bad
    from pg_policies
   where schemaname = 'public'
     and replace(coalesce(qual, '') || ' ' || coalesce(with_check, ''),
                 '( SELECT auth.uid() AS uid)', '') like '%auth.uid()%';
  if bad is not null then
    raise exception 'FAIL: these policies call auth.uid() once per row: %', bad;
  end if;
end $$;
do $$
declare
  bad text;
begin
  select string_agg(c.conrelid::regclass::text || ' (' || c.conname || ')', ', ') into bad
    from pg_constraint c
    join pg_namespace n on n.oid = c.connamespace
   where c.contype = 'f'
     and n.nspname = 'public'
     and not exists (
       select 1 from pg_index i
        where i.indrelid = c.conrelid
          and (string_to_array(i.indkey::text, ' ')::int2[])[1:cardinality(c.conkey)] = c.conkey
     );
  if bad is not null then
    raise exception 'FAIL: these foreign keys have no index: %', bad;
  end if;
end $$;
reset role;
rollback to savepoint t;
select 'dry run passed: 0064 with 2 tests' as result;
rollback;
