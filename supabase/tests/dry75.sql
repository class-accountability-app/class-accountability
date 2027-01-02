-- =============================================================================
-- dry75.sql — dry run of 0075 with its tests
-- =============================================================================
-- Paste this whole file into the Supabase dashboard's SQL editor and run it.
-- It is ONE transaction that ends in ROLLBACK: nothing is kept. Success is the
-- final row: result = 'dry run passed: 0075 with 3 tests'. A failure shows
-- 'FAIL: ...' instead.
-- Made from the migration, rls_leaving_and_reopening, rls_task_documents and rls_swap_students
-- (without their own begin/rollback, comment lines left out). Regenerate it if
-- any of them changes.
-- =============================================================================
begin;
set local lock_timeout = '10s';
create or replace function public.keep_task_input_mode()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  doc task_documents%rowtype;
begin
  if new.owner_id is not null
     and new.owner_id is distinct from old.owner_id
     and new.input_mode = old.input_mode then
    select * into doc from task_documents d where d.task_id = new.id;
    if found and new.input_mode = 'document' and doc.user_id <> new.owner_id then
      if doc.char_count = 0 and not exists (select 1 from task_progress p where p.task_id = new.id) then
        delete from task_documents d where d.task_id = new.id;
      else
        new.input_mode := 'manual';
      end if;
      return new;
    end if;
    if found and new.input_mode = 'manual' and new.metric = 'characters' and doc.user_id = new.owner_id
       and not exists (select 1 from task_progress p where p.task_id = new.id and p.source <> 'document')
       and not exists (select 1 from task_sources s where s.task_id = new.id) then
      new.input_mode := 'document';
      return new;
    end if;
  end if;

  if new.input_mode is not distinct from old.input_mode then
    return new;
  end if;
  if new.input_mode = 'document' and exists (select 1 from task_progress where task_id = new.id) then
    raise exception 'a task with progress can''t become a document' using errcode = 'SP006';
  end if;
  if old.input_mode = 'document' and exists (select 1 from task_documents where task_id = new.id and char_count > 0) then
    raise exception 'a document with text can''t go back' using errcode = 'SP006';
  end if;
  return new;
end;
$$;
revoke execute on function public.keep_task_input_mode() from public, anon, authenticated;

alter table public.project_tasks disable trigger project_tasks_keep_input_mode;
update public.project_tasks t
   set input_mode = 'manual'
  from public.task_documents d, public.projects pr
 where d.task_id = t.id
   and pr.id = t.project_id
   and pr.status = 'active'
   and t.input_mode = 'document'
   and t.owner_id <> d.user_id;
alter table public.project_tasks enable trigger project_tasks_keep_input_mode;

create function public.reopen_project(p_project uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  proj projects%rowtype;
begin
  if not public.is_project_member(p_project) then
    raise exception 'not a member of this project' using errcode = '42501';
  end if;
  select * into proj from projects where id = p_project;
  perform 1 from pairings where id = proj.pairing_id for no key update;
  if proj.class_project_id is null
     and (select count(*) from projects
          where pairing_id = proj.pairing_id and status = 'active' and class_project_id is null
            and id <> p_project) >= 20 then
    raise exception 'a team has at most 20 projects of its own at once' using errcode = 'SP027';
  end if;
  update projects set status = 'active', finished_at = null
  where id = p_project and status = 'done';
end;
$$;
revoke execute on function public.reopen_project(uuid) from public, anon;
grant execute on function public.reopen_project(uuid) to authenticated;

create table private.team_changes (
  user_id uuid not null,
  class_id uuid not null,
  old_team text not null check (old_team in ('none', 'stays', 'gone')),
  changed_at timestamptz not null default now(),
  primary key (user_id, class_id),
  foreign key (user_id, class_id) references public.class_memberships (user_id, class_id) on delete cascade
);
alter table private.team_changes enable row level security;
revoke all on private.team_changes from public, anon, authenticated;

create function private.note_team_change(p_class uuid, p_user uuid, p_old_team text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.team_changes as c (user_id, class_id, old_team)
  values (p_user, p_class, p_old_team)
  on conflict (user_id, class_id) do update
    set changed_at = now(),
        old_team = case when c.old_team = 'gone' or excluded.old_team = 'none' then c.old_team else excluded.old_team end;
$$;
revoke execute on function private.note_team_change(uuid, uuid, text) from public, anon, authenticated;

create or replace function private.place_student(p_class uuid, p_user uuid, p_to uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  current_pod uuid;
  members integer;
  old_team text := 'none';
begin
  if not exists (select 1 from class_memberships where class_id = p_class and user_id = p_user and role = 'student') then
    raise exception 'not a student of this class' using errcode = 'SP003';
  end if;

  select pm.pairing_id into current_pod
  from pairing_members pm join pairings p on p.id = pm.pairing_id
  where pm.user_id = p_user and p.class_id = p_class and p.status = 'active';

  if current_pod is not distinct from p_to then
    return;
  end if;

  if p_to is not null then
    if not exists (select 1 from pairings where id = p_to and class_id = p_class and status = 'active') then
      raise exception 'that team is not in this class' using errcode = '42501';
    end if;
    perform 1 from pairings where id = p_to for update;
    select count(*) into members from pairing_members where pairing_id = p_to;
    if members >= private.team_size_limit(p_class) then
      raise exception 'this team is full' using errcode = 'SP014';
    end if;
  end if;

  if current_pod is not null then
    old_team := 'stays';
    perform 1 from pairings where id = current_pod for update;
    delete from pairing_members where pairing_id = current_pod and user_id = p_user;
    delete from pod_invitations
    where pod_id = current_pod and kind = 'invite' and inviter_id = p_user and status = 'pending';
    if not exists (select 1 from pairing_members where pairing_id = current_pod) then
      delete from pairings where id = current_pod;
      old_team := 'gone';
    end if;
  end if;

  if p_to is not null then
    insert into pairing_members (pairing_id, user_id) values (p_to, p_user);
    delete from pod_invitations where class_id = p_class and invitee_id = p_user and status = 'pending';
  end if;

  perform private.note_team_change(p_class, p_user, old_team);
end;
$$;
revoke execute on function private.place_student(uuid, uuid, uuid) from public, anon, authenticated;

create or replace function public.organizer_swap_students(p_class uuid, p_a uuid, p_b uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  pod_a uuid;
  pod_b uuid;
begin
  if not public.is_class_organizer(p_class) then
    raise exception 'only the class organizer can swap students' using errcode = '42501';
  end if;

  select pm.pairing_id into pod_a
  from pairing_members pm join pairings p on p.id = pm.pairing_id
  where pm.user_id = p_a and p.class_id = p_class and p.status = 'active';
  select pm.pairing_id into pod_b
  from pairing_members pm join pairings p on p.id = pm.pairing_id
  where pm.user_id = p_b and p.class_id = p_class and p.status = 'active';

  if pod_a is null or pod_b is null or pod_a = pod_b then
    raise exception 'both students must be in two different teams of this class' using errcode = 'SP017';
  end if;

  perform 1 from pairings where id in (pod_a, pod_b) order by id for update;

  delete from pairing_members where pairing_id = pod_a and user_id = p_a;
  delete from pairing_members where pairing_id = pod_b and user_id = p_b;
  delete from pod_invitations
  where status = 'pending' and kind = 'invite'
    and ((pod_id = pod_a and inviter_id = p_a) or (pod_id = pod_b and inviter_id = p_b));

  insert into pairing_members (pairing_id, user_id) values (pod_b, p_a), (pod_a, p_b);

  perform private.note_team_change(p_class, p_a, 'stays');
  perform private.note_team_change(p_class, p_b, 'stays');
end;
$$;
revoke execute on function public.organizer_swap_students(uuid, uuid, uuid) from public, anon;
grant execute on function public.organizer_swap_students(uuid, uuid, uuid) to authenticated;

create function public.my_team_changes()
returns table (class_id uuid, old_team text, changed_at timestamptz)
language sql
security definer
set search_path = ''
stable
as $$
  select c.class_id, c.old_team, c.changed_at
  from private.team_changes c
  where c.user_id = (select auth.uid())
  order by c.changed_at desc;
$$;
revoke execute on function public.my_team_changes() from public, anon;
grant execute on function public.my_team_changes() to authenticated;

create function public.seen_team_change(p_class uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.team_changes c where c.user_id = (select auth.uid()) and c.class_id = p_class;
$$;
revoke execute on function public.seen_team_change(uuid) from public, anon;
grant execute on function public.seen_team_change(uuid) to authenticated;
savepoint one_test;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000075a1', 'rls-test-la@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000075b2', 'rls-test-lb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000075c3', 'rls-test-lc@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000075d4', 'rls-test-ld@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000075f6', 'rls-test-ln@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000075e5', 'rls-test-lo@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000075e6', 'rls-test-lx@andrew.ac.jp', 'authenticated', 'authenticated');

insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000075c001', 'RLS test class K', 'Test', 'test', '00000000-0000-4000-8000-0000000075e5'),
  ('00000000-0000-4000-8000-00000075c002', 'RLS test class L', 'Test', 'test', '00000000-0000-4000-8000-0000000075e6');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000075a1', '00000000-0000-4000-8000-00000075c001', 'student'),
  ('00000000-0000-4000-8000-0000000075b2', '00000000-0000-4000-8000-00000075c001', 'student'),
  ('00000000-0000-4000-8000-0000000075c3', '00000000-0000-4000-8000-00000075c001', 'student'),
  ('00000000-0000-4000-8000-0000000075d4', '00000000-0000-4000-8000-00000075c001', 'student'),
  ('00000000-0000-4000-8000-0000000075f6', '00000000-0000-4000-8000-00000075c001', 'student'),
  ('00000000-0000-4000-8000-0000000075e5', '00000000-0000-4000-8000-00000075c001', 'organizer'),
  ('00000000-0000-4000-8000-0000000075e6', '00000000-0000-4000-8000-00000075c002', 'organizer')
on conflict (user_id, class_id) do nothing;

insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000075ff', '00000000-0000-4000-8000-00000075c001'),
  ('00000000-0000-4000-8000-0000000075aa', '00000000-0000-4000-8000-00000075c001');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000075ff', '00000000-0000-4000-8000-0000000075a1'),
  ('00000000-0000-4000-8000-0000000075ff', '00000000-0000-4000-8000-0000000075b2'),
  ('00000000-0000-4000-8000-0000000075ff', '00000000-0000-4000-8000-0000000075c3'),
  ('00000000-0000-4000-8000-0000000075aa', '00000000-0000-4000-8000-0000000075d4');

insert into public.projects (id, pairing_id, title, created_by) values
  ('00000000-0000-4000-8000-000000750001', '00000000-0000-4000-8000-0000000075ff', 'P', '00000000-0000-4000-8000-0000000075a1'),
  ('00000000-0000-4000-8000-000000750003', '00000000-0000-4000-8000-0000000075aa', 'R', '00000000-0000-4000-8000-0000000075d4');
insert into public.project_tasks (id, project_id, title, owner_id, metric, target_amount, input_mode)
select x.id::uuid, '00000000-0000-4000-8000-000000750001', x.title, '00000000-0000-4000-8000-0000000075a1', 'characters', 100, 'document'
from (values ('00000000-0000-4000-8000-000000750101', 'T1'),
             ('00000000-0000-4000-8000-000000750102', 'T2'),
             ('00000000-0000-4000-8000-000000750103', 'T3')) as x(id, title);

create function pg_temp.act_as(p_who text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    case when p_who = 'anon' then '{"role":"anon"}'
         else json_build_object('sub', '00000000-0000-4000-8000-0000000075' || p_who, 'role', 'authenticated')::text end, true);
end $$;
create function pg_temp.mode_of(p_task text) returns text language sql security definer as
$$ select input_mode from public.project_tasks where id = ('00000000-0000-4000-8000-000000750' || p_task)::uuid $$;
create function pg_temp.sum_of(p_task text) returns numeric language sql security definer as
$$ select coalesce(sum(progress_value), 0) from public.task_progress where task_id = ('00000000-0000-4000-8000-000000750' || p_task)::uuid $$;
create function pg_temp.note_of(p_who text) returns text language sql security definer as
$$ select old_team from private.team_changes where user_id = ('00000000-0000-4000-8000-0000000075' || p_who)::uuid $$;

select pg_temp.act_as('a1');
set local role authenticated;
do $$
declare
  doc constant jsonb := '{"type":"doc","content":[{"type":"paragraph"}]}';
begin
  perform public.save_task_document('00000000-0000-4000-8000-000000750101', 0, doc, 50);
  perform public.save_task_document('00000000-0000-4000-8000-000000750102', 0, doc, 0);
  perform public.save_task_document('00000000-0000-4000-8000-000000750103', 0, doc, 30);
  perform public.leave_pod('00000000-0000-4000-8000-0000000075ff');
end $$;
reset role;
do $$
begin
  if pg_temp.note_of('a1') is not null then raise exception 'FAIL: someone who left by themselves needs no note'; end if;
  if pg_temp.mode_of('101') <> 'document' or pg_temp.sum_of('101') <> 50 then
    raise exception 'FAIL: a task nobody has taken yet stays as it was';
  end if;
end $$;

select pg_temp.act_as('b2');
set local role authenticated;
do $$
declare
  t1 constant uuid := '00000000-0000-4000-8000-000000750101';
  t2 constant uuid := '00000000-0000-4000-8000-000000750102';
begin
  update public.project_tasks set owner_id = '00000000-0000-4000-8000-0000000075b2'
  where id in (t1, t2, '00000000-0000-4000-8000-000000750103');

  if pg_temp.mode_of('101') <> 'manual' then raise exception 'FAIL: a taken text should become an ordinary task'; end if;
  insert into public.task_progress (task_id, user_id, progress_value, source, client_id)
  values (t1, '00000000-0000-4000-8000-0000000075b2', 50, 'manual', gen_random_uuid());
  if pg_temp.sum_of('101') <> 100 then raise exception 'FAIL: the count should go on from 50'; end if;
  if (select status from public.project_tasks where id = t1) <> 'done' then raise exception 'FAIL: it should be done at its goal'; end if;

  if exists (select 1 from public.task_documents) or exists (select 1 from public.task_document_versions) then
    raise exception 'FAIL: B can read A''s text';
  end if;
  if public.can_delete_task(t1) then raise exception 'FAIL: B could delete A''s text with the task'; end if;
  begin
    update public.project_tasks set input_mode = 'document' where id = t1;
    raise exception 'FAIL: a task with progress became a document';
  exception when sqlstate 'SP006' then null;
  end;

  if pg_temp.mode_of('102') <> 'document' then raise exception 'FAIL: an empty text should stay one'; end if;
  perform public.save_task_document(t2, 0, '{"type":"doc","content":[]}', 7);
  if pg_temp.sum_of('102') <> 7 then raise exception 'FAIL: B could not write in the empty task'; end if;

  insert into public.task_progress (task_id, user_id, progress_value, source, client_id)
  values ('00000000-0000-4000-8000-000000750103', '00000000-0000-4000-8000-0000000075b2', 5, 'manual', gen_random_uuid());
  update public.project_tasks set owner_id = null where id in (t1, '00000000-0000-4000-8000-000000750103');
end $$;
reset role;
do $$
begin
  if (select count(*) from public.task_documents where user_id = '00000000-0000-4000-8000-0000000075a1') <> 2 then
    raise exception 'FAIL: A''s two texts should still be there';
  end if;
end $$;

insert into public.project_tasks (id, project_id, title, owner_id, metric, input_mode) values
  ('00000000-0000-4000-8000-000000750104', '00000000-0000-4000-8000-000000750001', 'T4', null, 'characters', 'document');
insert into public.task_documents (task_id, user_id, content, char_count, version) values
  ('00000000-0000-4000-8000-000000750104', '00000000-0000-4000-8000-0000000075a1', '{"type":"doc","content":[]}', 20, 1);
insert into public.task_progress (task_id, user_id, source, progress_value) values
  ('00000000-0000-4000-8000-000000750104', '00000000-0000-4000-8000-0000000075a1', 'document', 20);
select pg_temp.act_as('c3');
set local role authenticated;
update public.project_tasks set owner_id = '00000000-0000-4000-8000-0000000075c3' where id = '00000000-0000-4000-8000-000000750104';
do $$ begin
  if pg_temp.mode_of('104') <> 'manual' then raise exception 'FAIL: T4 should be ordinary for C'; end if;
end $$;
update public.project_tasks set owner_id = null where id = '00000000-0000-4000-8000-000000750104';
reset role;

select pg_temp.act_as('e5');
set local role authenticated;
select public.organizer_move_student('00000000-0000-4000-8000-00000075c001', '00000000-0000-4000-8000-0000000075a1', '00000000-0000-4000-8000-0000000075ff');
reset role;
select pg_temp.act_as('a1');
set local role authenticated;
do $$
begin
  update public.project_tasks set owner_id = '00000000-0000-4000-8000-0000000075a1'
  where id in ('00000000-0000-4000-8000-000000750104', '00000000-0000-4000-8000-000000750103');
  if pg_temp.mode_of('104') <> 'document' then raise exception 'FAIL: the writer should get their text back'; end if;
  if pg_temp.mode_of('103') <> 'manual' then raise exception 'FAIL: with B''s entry on it, it stays ordinary'; end if;
  perform public.save_task_document('00000000-0000-4000-8000-000000750104', 1, '{"type":"doc","content":[]}', 25);
  if pg_temp.sum_of('104') <> 25 then raise exception 'FAIL: writing on should count from 20'; end if;
end $$;

do $$
declare
  p constant uuid := '00000000-0000-4000-8000-000000750001';
begin
  perform public.finish_project(p);
  begin
    update public.projects set status = 'active', finished_at = null where id = p;
    if (select status from public.projects where id = p) <> 'done' then raise exception 'FAIL: a student reopened it directly'; end if;
  exception when insufficient_privilege then null;
  end;
end $$;

select pg_temp.act_as('d4');
do $$ begin
  perform public.reopen_project('00000000-0000-4000-8000-000000750001');
  raise exception 'FAIL: another team reopened it';
exception when insufficient_privilege then null;
end $$;
select pg_temp.act_as('e5');
do $$ begin
  perform public.reopen_project('00000000-0000-4000-8000-000000750001');
  raise exception 'FAIL: the teacher reopened it';
exception when insufficient_privilege then null;
end $$;
reset role;
select pg_temp.act_as('anon');
set local role anon;
do $$ begin
  perform public.reopen_project('00000000-0000-4000-8000-000000750001');
  raise exception 'FAIL: anon reopened it';
exception when insufficient_privilege then null;
end $$;
do $$ begin
  perform public.my_team_changes();
  raise exception 'FAIL: anon ran my_team_changes';
exception when insufficient_privilege then null;
end $$;
do $$ begin
  perform public.seen_team_change('00000000-0000-4000-8000-00000075c001');
  raise exception 'FAIL: anon ran seen_team_change';
exception when insufficient_privilege then null;
end $$;
reset role;

select pg_temp.act_as('b2');
set local role authenticated;
do $$
declare
  p constant uuid := '00000000-0000-4000-8000-000000750001';
begin
  begin
    perform public.submit_checkin(p, null);
    raise exception 'FAIL: a finished project took a check-in';
  exception when sqlstate 'SP016' then null;
  end;
  perform public.reopen_project(p);
  if not exists (select 1 from public.projects where id = p and status = 'active' and finished_at is null) then
    raise exception 'FAIL: B could not reopen it';
  end if;
  perform public.submit_checkin(p, null);
  perform public.reopen_project(p);
  perform public.finish_project(p);
end $$;
reset role;

insert into public.class_projects (id, class_id, title) values
  ('00000000-0000-4000-8000-00000075cc01', '00000000-0000-4000-8000-00000075c001', 'Q');
insert into public.projects (id, pairing_id, title, created_by, class_project_id, status, finished_at) values
  ('00000000-0000-4000-8000-000000750002', '00000000-0000-4000-8000-0000000075ff', 'Q', null, '00000000-0000-4000-8000-00000075cc01', 'done', now());
insert into public.projects (pairing_id, title, created_by)
select '00000000-0000-4000-8000-0000000075ff', 'own ' || n, '00000000-0000-4000-8000-0000000075b2' from generate_series(1, 20) n;
select pg_temp.act_as('b2');
set local role authenticated;
do $$ begin
  perform public.reopen_project('00000000-0000-4000-8000-000000750001');
  raise exception 'FAIL: a 21st project was reopened';
exception when sqlstate 'SP027' then null;
end $$;
do $$ begin
  perform public.reopen_project('00000000-0000-4000-8000-000000750002');
  if (select status from public.projects where id = '00000000-0000-4000-8000-000000750002') <> 'active' then
    raise exception 'FAIL: the teacher''s project should reopen, it isn''t counted';
  end if;
end $$;
reset role;

do $$ begin
  if pg_temp.note_of('a1') is distinct from 'none' then raise exception 'FAIL: A was put into a team and should be told'; end if;
end $$;
select pg_temp.act_as('e5');
set local role authenticated;
do $$
declare
  k constant uuid := '00000000-0000-4000-8000-00000075c001';
  f constant uuid := '00000000-0000-4000-8000-0000000075ff';
  g constant uuid := '00000000-0000-4000-8000-0000000075aa';
begin
  perform public.organizer_move_student(k, '00000000-0000-4000-8000-0000000075c3', f);
  if pg_temp.note_of('c3') is not null then raise exception 'FAIL: C was told of a move that wasn''t one'; end if;
  perform public.organizer_swap_students(k, '00000000-0000-4000-8000-0000000075b2', '00000000-0000-4000-8000-0000000075d4');
  if pg_temp.note_of('b2') is distinct from 'stays' or pg_temp.note_of('d4') is distinct from 'stays' then
    raise exception 'FAIL: both who were swapped should be told';
  end if;
  perform public.organizer_move_student(k, '00000000-0000-4000-8000-0000000075b2', null);
  if exists (select 1 from public.pairings where id = g) then raise exception 'FAIL: the empty team should be gone'; end if;
  perform public.organizer_move_student(k, '00000000-0000-4000-8000-0000000075b2', f);
  if pg_temp.note_of('b2') is distinct from 'gone' then raise exception 'FAIL: B should hear that the team went'; end if;
  perform public.organizer_create_team(k, null, array['00000000-0000-4000-8000-0000000075f6']::uuid[]);
  if pg_temp.note_of('f6') is distinct from 'none' then raise exception 'FAIL: N was put into a team and should be told'; end if;
  if exists (select 1 from public.my_team_changes()) then raise exception 'FAIL: the teacher reads a student''s note'; end if;
  perform public.seen_team_change(k);
  if pg_temp.note_of('b2') is null then raise exception 'FAIL: the teacher cleared a student''s note'; end if;
  begin
    perform 1 from private.team_changes;
    raise exception 'FAIL: private.team_changes is readable';
  exception when insufficient_privilege then null;
  end;
end $$;

select pg_temp.act_as('b2');
do $$
declare
  k constant uuid := '00000000-0000-4000-8000-00000075c001';
begin
  if (select string_agg(class_id::text || old_team, ',') from public.my_team_changes()) is distinct from k::text || 'gone' then
    raise exception 'FAIL: B should read one note, their own';
  end if;
  perform public.seen_team_change(k);
  if exists (select 1 from public.my_team_changes()) then raise exception 'FAIL: a note that was read is still there'; end if;
  if pg_temp.note_of('d4') is null then raise exception 'FAIL: B cleared D''s note'; end if;
  begin
    perform private.note_team_change(k, '00000000-0000-4000-8000-0000000075d4', 'gone');
    raise exception 'FAIL: a student wrote a note';
  exception when insufficient_privilege then null;
  end;
end $$;

select pg_temp.act_as('d4');
select public.leave_class('00000000-0000-4000-8000-00000075c001');
reset role;
do $$ begin
  if pg_temp.note_of('d4') is not null then raise exception 'FAIL: D left the class, the note stayed'; end if;
end $$;
reset role;
rollback to savepoint one_test;
savepoint one_test;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000030a1', 'rls-test-wa@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000030b2', 'rls-test-wb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000030c3', 'rls-test-wc@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000030e5', 'rls-test-wo@andrew.ac.jp', 'authenticated', 'authenticated');

insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000030c1a5', 'RLS test class K', 'Test', 'test',
   '00000000-0000-4000-8000-0000000030e5');

insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000030a1', '00000000-0000-4000-8000-00000030c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000030b2', '00000000-0000-4000-8000-00000030c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000030c3', '00000000-0000-4000-8000-00000030c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000030e5', '00000000-0000-4000-8000-00000030c1a5', 'organizer')
on conflict (user_id, class_id) do nothing;

insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000030f1', '00000000-0000-4000-8000-00000030c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000030f1', '00000000-0000-4000-8000-0000000030a1'),
  ('00000000-0000-4000-8000-0000000030f1', '00000000-0000-4000-8000-0000000030b2');

insert into public.projects (id, pairing_id, title, created_by)
select '00000000-0000-4000-8000-000000300001', '00000000-0000-4000-8000-0000000030f1', 'P',
       '00000000-0000-4000-8000-0000000030a1'
where not exists (select 1 from public.projects where pairing_id = '00000000-0000-4000-8000-0000000030f1');

insert into public.project_tasks (id, project_id, title, owner_id, metric, target_amount)
select x.id::uuid, pr.id, x.title, '00000000-0000-4000-8000-0000000030a1', 'characters', 3000
from public.projects pr,
     (values ('00000000-0000-4000-8000-000000300101', 'Script'),
             ('00000000-0000-4000-8000-000000300102', 'Notes')) as x(id, title)
where pr.pairing_id = '00000000-0000-4000-8000-0000000030f1';

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000030a1","role":"authenticated"}', true);
set local role authenticated;

do $$
declare
  t1 constant uuid := '00000000-0000-4000-8000-000000300101';
  t2 constant uuid := '00000000-0000-4000-8000-000000300102';
  r record;
  n numeric;
begin
  insert into public.task_progress (task_id, user_id, progress_value) values (t2, auth.uid(), 100);
  begin
    update public.project_tasks set input_mode = 'document' where id = t2;
    raise exception 'FAIL: a task with progress must not become a document';
  exception when sqlstate 'SP006' then null;
  end;

  update public.project_tasks set input_mode = 'document' where id = t1;
  select * into r from public.save_task_document(t1, 0, '{"type":"doc","content":[{"type":"paragraph"}]}', 120);
  if r.status <> 'saved' or r.version <> 1 then raise exception 'FAIL: first save gave %', r; end if;
  select * into r from public.save_task_document(t1, 1, '{"type":"doc","content":[{"type":"paragraph"}]}', 90);
  select sum(progress_value) into n from public.task_progress where task_id = t1;
  if n is distinct from 90 then raise exception 'FAIL: logged total should equal the count (90), got %', n; end if;
  if (select count(*) from public.task_progress where task_id = t1) <> 1 then
    raise exception 'FAIL: two saves in one session should share one progress row';
  end if;
  if (select count(*) from public.task_document_versions where task_id = t1) <> 1 then
    raise exception 'FAIL: two saves within 10 minutes should make one autosave version';
  end if;

  select * into r from public.save_task_document(t1, 0, '{"type":"doc","content":[]}', 5);
  if r.status <> 'conflict' or r.char_count <> 90 then raise exception 'FAIL: stale save should conflict, got %', r; end if;
  if (select char_count from public.task_documents where task_id = t1) <> 90 then
    raise exception 'FAIL: a conflicting save changed the document';
  end if;

  begin
    perform public.save_task_document(t1, 2, '{"type":"doc"}', 100001);
    raise exception 'FAIL: over 100,000 characters must be refused';
  exception when sqlstate 'SP005' then null;
  end;
  begin
    perform public.save_task_document(t1, 2, jsonb_build_object('type', 'doc', 'pad', repeat('x', 1000001)), 10);
    raise exception 'FAIL: over 1,000,000 bytes of JSON were saved';
  exception when sqlstate 'SP005' then null;
  end;
  begin
    perform public.keep_task_document_version(t1, '{"type":"doc"}', 100001);
    raise exception 'FAIL: keep_task_document_version took 100,001 characters';
  exception when sqlstate 'SP005' then null;
  end;
  begin
    perform public.save_task_document(t1, 2, '{"type":"doc"}', 10, 'whatever');
    raise exception 'FAIL: an unknown version reason was accepted';
  exception when invalid_parameter_value then null;
  end;

  begin
    perform public.save_task_document(t2, 0, '{"type":"doc"}', 10);
    raise exception 'FAIL: save_task_document wrote to a manual task';
  exception when insufficient_privilege then null;
  end;

  begin
    insert into public.task_documents (task_id, user_id, content) values (t2, auth.uid(), '{}');
    raise exception 'FAIL: A inserted a document directly';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.task_documents set char_count = 5 where task_id = t1;
    raise exception 'FAIL: A updated a document directly';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.task_documents where task_id = t1;
    raise exception 'FAIL: A deleted a document directly';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.task_document_versions (task_id, user_id, content, char_count, reason)
    values (t1, auth.uid(), '{}', 1, 'autosave');
    raise exception 'FAIL: A inserted a version directly';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.task_document_versions where task_id = t1;
    raise exception 'FAIL: A deleted versions directly';
  exception when insufficient_privilege then null;
  end;
  update public.task_progress set progress_value = 5000 where task_id = t1 and source = 'document';
  if found then raise exception 'FAIL: A edited a document progress row'; end if;
  delete from public.task_progress where task_id = t1 and source = 'document';
  if found then raise exception 'FAIL: A deleted a document progress row'; end if;

  begin
    insert into public.task_progress (task_id, user_id, progress_value) values (t1, auth.uid(), 10);
    raise exception 'FAIL: manual progress on a document task must be refused';
  exception when sqlstate 'SP007' then null;
  end;
  begin
    update public.project_tasks set input_mode = 'manual' where id = t1;
    raise exception 'FAIL: a document with text must not go back to manual';
  exception when sqlstate 'SP006' then null;
  end;

  perform public.keep_task_document_version(t1, '{"type":"doc","content":[]}', 3);
  if (select count(*) from public.task_document_versions where task_id = t1) < 2 then
    raise exception 'FAIL: versions should be kept';
  end if;

  select * into r from public.save_task_document(t1, 2, '{"type":"doc","content":[]}', 100000, 'before_restore');
  if r.status <> 'saved' or (select count(*) from public.task_document_versions
       where task_id = t1 and reason = 'before_restore' and char_count = 90) <> 1 then
    raise exception 'FAIL: before_restore did not keep the current text as a version, or 100,000 was refused';
  end if;
  select * into r from public.save_task_document(t1, 3, '{"type":"doc","content":[]}', 90);
end $$;

reset role;

do $$
begin
  insert into public.project_tasks (project_id, title, owner_id, metric, unit, input_mode)
  values ('00000000-0000-4000-8000-000000300001', 'Slides', '00000000-0000-4000-8000-0000000030a1',
          'count', 'slides', 'document');
  raise exception 'FAIL: a slide count became a document';
exception when check_violation then null;
end $$;

reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000030b2","role":"authenticated"}', true);
set local role authenticated;

do $$
declare
  t1 constant uuid := '00000000-0000-4000-8000-000000300101';
  n numeric;
begin
  if exists (select 1 from public.task_documents) or exists (select 1 from public.task_document_versions) then
    raise exception 'FAIL: a teammate must not read the text or its versions';
  end if;
  select total into n from public.project_task_totals('00000000-0000-4000-8000-000000300001') where task_id = t1;
  if n is distinct from 90 then raise exception 'FAIL: a teammate should see the count (90), got %', n; end if;
  begin
    perform public.save_task_document(t1, 2, '{"type":"doc"}', 1);
    raise exception 'FAIL: a teammate must not save someone else''s task';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.keep_task_document_version(t1, '{"type":"doc"}', 1);
    raise exception 'FAIL: a teammate must not add versions';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
update public.project_tasks set owner_id = '00000000-0000-4000-8000-0000000030b2'
where id = '00000000-0000-4000-8000-000000300101';
set local role authenticated;
do $$
begin
  if exists (select 1 from public.task_documents) then
    raise exception 'FAIL: a new owner must not read the previous writer''s text';
  end if;
  perform public.save_task_document('00000000-0000-4000-8000-000000300101', 2, '{"type":"doc"}', 1);
  raise exception 'FAIL: a new owner must not overwrite the previous writer''s text';
exception when insufficient_privilege then null;
end $$;

reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000030c3","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.task_documents) or exists (select 1 from public.task_document_versions) then
    raise exception 'FAIL: a classmate outside the pod must not read task documents';
  end if;
end $$;

reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000030e5","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.task_documents) or exists (select 1 from public.task_document_versions) then
    raise exception 'FAIL: an organizer must not read task documents';
  end if;
end $$;

reset role;
set local role anon;
do $$
begin
  perform 1 from public.task_documents;
  raise exception 'FAIL: anon must not read task_documents';
exception when insufficient_privilege then null;
end $$;

do $$
begin
  begin
    perform 1 from public.task_document_versions;
    raise exception 'FAIL: anon must not read task_document_versions';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.save_task_document('00000000-0000-4000-8000-000000300101', 0, '{}', 1);
    raise exception 'FAIL: anon can call save_task_document';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;

do $$
begin
  if has_function_privilege('anon', 'public.save_task_document(uuid, integer, jsonb, integer, text)', 'execute')
     or has_function_privilege('anon', 'public.keep_task_document_version(uuid, jsonb, integer)', 'execute') then
    raise exception 'FAIL: anon may execute a task document function';
  end if;
end $$;

delete from public.project_tasks where id = '00000000-0000-4000-8000-000000300101';
do $$
declare
  t1 constant uuid := '00000000-0000-4000-8000-000000300101';
begin
  if exists (select 1 from public.task_documents where task_id = t1)
     or exists (select 1 from public.task_document_versions where task_id = t1)
     or exists (select 1 from public.task_progress where task_id = t1) then
    raise exception 'FAIL: deleting a task left its text, versions or progress';
  end if;
  if (select sum(progress_value) from public.task_progress
      where task_id = '00000000-0000-4000-8000-000000300102') is distinct from 100 then
    raise exception 'FAIL: A''s other task lost its progress';
  end if;
end $$;
reset role;
rollback to savepoint one_test;
savepoint one_test;
insert into auth.users (id, email, aud, role)
select ('00000000-0000-4000-8000-0000000039' || lpad(to_hex(n), 2, '0'))::uuid,
       'rls-test-sw' || n || '@andrew.ac.jp', 'authenticated', 'authenticated'
from generate_series(1, 13) n;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000039e5', 'rls-test-swo@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000039e6', 'rls-test-swx@andrew.ac.jp', 'authenticated', 'authenticated');

insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000039c1a5', 'RLS test class K', 'Test', 'test', '00000000-0000-4000-8000-0000000039e5'),
  ('00000000-0000-4000-8000-00000039c1a6', 'RLS test class L', 'Test', 'test', '00000000-0000-4000-8000-0000000039e6');

insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000039e5', '00000000-0000-4000-8000-00000039c1a5', 'organizer'),
  ('00000000-0000-4000-8000-0000000039e6', '00000000-0000-4000-8000-00000039c1a6', 'organizer');
insert into public.class_memberships (user_id, class_id, role)
select ('00000000-0000-4000-8000-0000000039' || lpad(to_hex(n), 2, '0'))::uuid,
       '00000000-0000-4000-8000-00000039c1a5', 'student'
from generate_series(1, 13) n;

insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000039aa', '00000000-0000-4000-8000-00000039c1a5'),
  ('00000000-0000-4000-8000-0000000039bb', '00000000-0000-4000-8000-00000039c1a5');

insert into public.pairing_members (pairing_id, user_id)
select case when n <= 6 then '00000000-0000-4000-8000-0000000039aa'::uuid
            else '00000000-0000-4000-8000-0000000039bb'::uuid end,
       ('00000000-0000-4000-8000-0000000039' || lpad(to_hex(n), 2, '0'))::uuid
from generate_series(1, 12) n;

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000039e5","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  k  constant uuid := '00000000-0000-4000-8000-00000039c1a5';
  ta constant uuid := '00000000-0000-4000-8000-0000000039aa';
  tb constant uuid := '00000000-0000-4000-8000-0000000039bb';
  a1 constant uuid := '00000000-0000-4000-8000-000000003901';
  a2 constant uuid := '00000000-0000-4000-8000-000000003902';
  b1 constant uuid := '00000000-0000-4000-8000-000000003907';
  n0 constant uuid := '00000000-0000-4000-8000-00000000390d';
begin
  begin
    perform public.organizer_move_student(k, a1, tb);
    raise exception 'FAIL: moving into a full team must be refused';
  exception when sqlstate 'SP014' then null;
  end;

  perform public.organizer_swap_students(k, a1, b1);
  if (select pod_id from public.class_roster(k) where user_id = a1) is distinct from tb
     or (select pod_id from public.class_roster(k) where user_id = b1) is distinct from ta then
    raise exception 'FAIL: A1 and B1 should have changed teams';
  end if;
  if (select count(*) from public.class_roster(k) where pod_id = ta) <> 6
     or (select count(*) from public.class_roster(k) where pod_id = tb) <> 6 then
    raise exception 'FAIL: both teams should still have 6';
  end if;

  begin
    perform public.organizer_swap_students(k, a2, b1); -- B1 is now in TA, like A2
    raise exception 'FAIL: two students in the same team must not be swapped';
  exception when sqlstate 'SP017' then null;
  end;
  begin
    perform public.organizer_swap_students(k, a2, n0);
    raise exception 'FAIL: a student without a team must not be swapped';
  exception when sqlstate 'SP017' then null;
  end;
end $$;

reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000039e6","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.organizer_swap_students('00000000-0000-4000-8000-00000039c1a5',
    '00000000-0000-4000-8000-000000003902', '00000000-0000-4000-8000-000000003908');
  raise exception 'FAIL: another class''s organizer must not swap K''s students';
exception when insufficient_privilege then null;
end $$;

reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000003902","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.organizer_swap_students('00000000-0000-4000-8000-00000039c1a5',
    '00000000-0000-4000-8000-000000003902', '00000000-0000-4000-8000-000000003908');
  raise exception 'FAIL: a student must not swap anyone';
exception when insufficient_privilege then null;
end $$;

reset role;
set local role anon;
do $$
begin
  perform public.organizer_swap_students('00000000-0000-4000-8000-00000039c1a5',
    '00000000-0000-4000-8000-000000003902', '00000000-0000-4000-8000-000000003908');
  raise exception 'FAIL: anon must not run organizer_swap_students';
exception when insufficient_privilege then null;
end $$;

reset role;
reset role;
rollback to savepoint one_test;
select 'dry run passed: 0075 with 3 tests' as result;
rollback;
