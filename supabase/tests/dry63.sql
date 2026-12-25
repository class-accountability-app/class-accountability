-- =============================================================================
-- dry63.sql — dry run of 0063 with tests
-- =============================================================================
-- Paste this whole file into the Supabase dashboard's SQL editor and run it.
-- It is ONE transaction that ends in ROLLBACK: nothing is kept. Success is the
-- final row: result = 'dry run passed: 0063 with 2 tests'. A failure
-- shows 'FAIL: ...' instead.
-- Made from the migration, rls_edit_and_delete and rls_db_hardening (each
-- without its own begin/rollback, comment lines left out, each rolled back to
-- a savepoint). Regenerate it if any of those files change.
-- =============================================================================
begin;
set local lock_timeout = '10s';
create or replace function public.can_delete_task(p_task uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1
    from public.project_tasks t
    join public.projects pr on pr.id = t.project_id
    where t.id = p_task
      and pr.status = 'active'
      and public.is_project_member(t.project_id)
      and (t.owner_id is null or t.owner_id = (select auth.uid()))
      and not exists (
        select 1 from public.task_documents d
        where d.task_id = t.id and d.user_id <> (select auth.uid())
      )
  );
$$;
create or replace function public.can_delete_project(p_project uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1
    from public.projects pr
    where pr.id = p_project
      and pr.status = 'active'
      and pr.created_by = (select auth.uid())
      and pr.class_project_id is null
      and public.is_project_member(pr.id)
      and not exists (
        select 1 from public.project_tasks t
        join public.task_progress tp on tp.task_id = t.id
        where t.project_id = pr.id and tp.user_id <> (select auth.uid())
      )
      and not exists (
        select 1 from public.project_tasks t
        join public.task_documents d on d.task_id = t.id
        where t.project_id = pr.id and d.user_id <> (select auth.uid())
      )
      and not exists (
        select 1 from public.project_checkins c
        where c.project_id = pr.id and c.user_id <> (select auth.uid())
      )
      and not exists (
        select 1 from public.meeting_polls m
        where m.project_id = pr.id and m.created_by is distinct from (select auth.uid())
      )
      and not exists (
        select 1 from public.project_links l
        where l.project_id = pr.id and l.added_by is distinct from (select auth.uid())
      )
  );
$$;
create or replace function public.can_correct_progress(p_task uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1
    from public.project_tasks t
    join public.projects pr on pr.id = t.project_id
    where t.id = p_task
      and pr.status = 'active'
      and public.is_project_member(t.project_id)
      and not exists (select 1 from public.task_sources s where s.task_id = t.id)
  );
$$;
revoke execute on function public.can_delete_task(uuid), public.can_delete_project(uuid),
  public.can_correct_progress(uuid) from public, anon;
grant execute on function public.can_delete_task(uuid), public.can_delete_project(uuid),
  public.can_correct_progress(uuid) to authenticated;
alter policy "delete my pod's tasks" on public.project_tasks
  using ( public.can_delete_task(id) );
alter policy "delete my own project" on public.projects
  using ( public.can_delete_project(id) );
alter policy "edit my pod's project" on public.projects
  using ( status = 'active' and public.is_pod_member(pairing_id) );
alter policy "edit my own manual progress" on public.task_progress
  using ( user_id = (select auth.uid()) and source = 'manual' and public.can_correct_progress(task_id) );
alter policy "delete my own manual progress" on public.task_progress
  using ( user_id = (select auth.uid()) and source = 'manual' and public.can_correct_progress(task_id) );
savepoint t;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000063a1', 'rls-test-ea@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000063b2', 'rls-test-eb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000063e5', 'rls-test-eo@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000063f6', 'rls-test-ex@andrew.ac.jp', 'authenticated', 'authenticated');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000063c1a5', 'RLS test class K', 'Test', 'test', '00000000-0000-4000-8000-0000000063e5');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000063a1', '00000000-0000-4000-8000-00000063c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000063b2', '00000000-0000-4000-8000-00000063c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000063f6', '00000000-0000-4000-8000-00000063c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000063e5', '00000000-0000-4000-8000-00000063c1a5', 'organizer')
on conflict (user_id, class_id) do nothing;
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000063f1', '00000000-0000-4000-8000-00000063c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000063f1', '00000000-0000-4000-8000-0000000063a1'),
  ('00000000-0000-4000-8000-0000000063f1', '00000000-0000-4000-8000-0000000063b2');
insert into public.class_projects (id, class_id, title, tasks) values
  ('00000000-0000-4000-8000-000000630009', '00000000-0000-4000-8000-00000063c1a5', 'G list', '[]'::jsonb);
insert into public.projects (id, pairing_id, title, created_by, class_project_id) values
  ('00000000-0000-4000-8000-000000630001', '00000000-0000-4000-8000-0000000063f1', 'P', '00000000-0000-4000-8000-0000000063a1', null),
  ('00000000-0000-4000-8000-000000630002', '00000000-0000-4000-8000-0000000063f1', 'Q', '00000000-0000-4000-8000-0000000063a1', null),
  ('00000000-0000-4000-8000-000000630003', '00000000-0000-4000-8000-0000000063f1', 'D', '00000000-0000-4000-8000-0000000063a1', null),
  ('00000000-0000-4000-8000-000000630004', '00000000-0000-4000-8000-0000000063f1', 'G', '00000000-0000-4000-8000-0000000063a1',
   '00000000-0000-4000-8000-000000630009');
insert into public.project_tasks (id, project_id, title, owner_id, metric, unit, target_amount, input_mode) values
  ('00000000-0000-4000-8000-000000630101', '00000000-0000-4000-8000-000000630001', 'ta', '00000000-0000-4000-8000-0000000063a1', 'count', 'x', 10, 'manual'),
  ('00000000-0000-4000-8000-000000630102', '00000000-0000-4000-8000-000000630001', 'tb', '00000000-0000-4000-8000-0000000063b2', 'count', 'x', 10, 'manual'),
  ('00000000-0000-4000-8000-000000630103', '00000000-0000-4000-8000-000000630001', 'tn', null, 'status', null, null, 'manual'),
  ('00000000-0000-4000-8000-000000630104', '00000000-0000-4000-8000-000000630001', 'tl', '00000000-0000-4000-8000-0000000063a1', 'count', 'x', 10, 'manual'),
  ('00000000-0000-4000-8000-000000630105', '00000000-0000-4000-8000-000000630001', 'tw', null, 'characters', null, null, 'document'),
  ('00000000-0000-4000-8000-000000630201', '00000000-0000-4000-8000-000000630002', 'q1', '00000000-0000-4000-8000-0000000063a1', 'count', 'x', null, 'manual'),
  ('00000000-0000-4000-8000-000000630301', '00000000-0000-4000-8000-000000630003', 'd1', '00000000-0000-4000-8000-0000000063a1', 'count', 'x', null, 'manual');
insert into public.task_progress (id, task_id, user_id, progress_value) values
  ('00000000-0000-4000-8000-00000063e001', '00000000-0000-4000-8000-000000630101', '00000000-0000-4000-8000-0000000063a1', 3),
  ('00000000-0000-4000-8000-00000063e002', '00000000-0000-4000-8000-000000630102', '00000000-0000-4000-8000-0000000063b2', 4),
  ('00000000-0000-4000-8000-00000063e003', '00000000-0000-4000-8000-000000630104', '00000000-0000-4000-8000-0000000063a1', 5),
  ('00000000-0000-4000-8000-00000063e004', '00000000-0000-4000-8000-000000630301', '00000000-0000-4000-8000-0000000063a1', 6),
  ('00000000-0000-4000-8000-00000063e005', '00000000-0000-4000-8000-000000630201', '00000000-0000-4000-8000-0000000063a1', 7);
insert into public.task_sources (task_id, kind, file_id, label, linked_by) values
  ('00000000-0000-4000-8000-000000630104', 'slides', 'rls-test-file-0063', 'Deck', '00000000-0000-4000-8000-0000000063a1');
insert into public.task_documents (task_id, user_id, content, char_count) values
  ('00000000-0000-4000-8000-000000630105', '00000000-0000-4000-8000-0000000063b2', '{"type":"doc"}'::jsonb, 12);
update public.projects set status = 'done', finished_at = now() where id = '00000000-0000-4000-8000-000000630003';
create function pg_temp.sees_no_way_in(who text) returns void language plpgsql as $$
begin
  if public.can_delete_task('00000000-0000-4000-8000-000000630103')
     or public.can_delete_project('00000000-0000-4000-8000-000000630002')
     or public.can_correct_progress('00000000-0000-4000-8000-000000630101') then
    raise exception 'FAIL: % was told they may delete or correct', who;
  end if;
  delete from public.project_tasks where project_id = '00000000-0000-4000-8000-000000630001';
  if found then raise exception 'FAIL: % deleted a task', who; end if;
  delete from public.projects where pairing_id = '00000000-0000-4000-8000-0000000063f1';
  if found then raise exception 'FAIL: % deleted a project', who; end if;
  update public.task_progress set progress_value = 1;
  if found then raise exception 'FAIL: % changed progress', who; end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000063f6","role":"authenticated"}', true);
set local role authenticated;
select pg_temp.sees_no_way_in('a classmate');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000063e5","role":"authenticated"}', true);
select pg_temp.sees_no_way_in('the organizer');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000063b2","role":"authenticated"}', true);
do $$
begin
  update public.project_tasks set title = 'ta edited', target_amount = 12, due = '2030-01-01'
  where id = '00000000-0000-4000-8000-000000630101';
  if not found then raise exception 'FAIL: a teammate should be able to edit a task'; end if;
  update public.projects set title = 'P edited', checkin_every_days = 5 where id = '00000000-0000-4000-8000-000000630001';
  if not found then raise exception 'FAIL: a teammate should be able to edit the project'; end if;
  if public.can_delete_task('00000000-0000-4000-8000-000000630101') then
    raise exception 'FAIL: a teammate may delete A''s task';
  end if;
  delete from public.project_tasks where id = '00000000-0000-4000-8000-000000630101';
  if found then raise exception 'FAIL: a teammate deleted A''s task'; end if;
  update public.task_progress set progress_value = 1 where id = '00000000-0000-4000-8000-00000063e001';
  if found then raise exception 'FAIL: a teammate changed A''s entry'; end if;
  delete from public.task_progress where id = '00000000-0000-4000-8000-00000063e001';
  if found then raise exception 'FAIL: a teammate deleted A''s entry'; end if;
  delete from public.projects where id = '00000000-0000-4000-8000-000000630002';
  if found then raise exception 'FAIL: someone who didn''t start the project deleted it'; end if;
  if not public.can_delete_task('00000000-0000-4000-8000-000000630105') then
    raise exception 'FAIL: the writer should be able to delete an unowned task with their own text';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000063a1","role":"authenticated"}', true);
do $$
begin
  update public.task_progress set progress_value = 2, note = 'fixed' where id = '00000000-0000-4000-8000-00000063e001';
  if not found then raise exception 'FAIL: A could not correct their own entry'; end if;
  begin
    update public.task_progress set progress_value = 0 where id = '00000000-0000-4000-8000-00000063e001';
    raise exception 'FAIL: an entry was corrected to 0';
  exception when check_violation then null;
  end;
  delete from public.task_progress where id = '00000000-0000-4000-8000-00000063e001';
  if not found then raise exception 'FAIL: A could not delete their own entry'; end if;
  if public.can_correct_progress('00000000-0000-4000-8000-000000630104') then
    raise exception 'FAIL: an entry on a linked task counts as correctable';
  end if;
  update public.task_progress set progress_value = 1 where id = '00000000-0000-4000-8000-00000063e003';
  if found then raise exception 'FAIL: an entry changed while its task is counted from Google'; end if;
  delete from public.task_progress where id = '00000000-0000-4000-8000-00000063e003';
  if found then raise exception 'FAIL: an entry was deleted while its task is counted from Google'; end if;
  delete from public.task_progress where id = '00000000-0000-4000-8000-00000063e004';
  if found then raise exception 'FAIL: an entry of a finished project was deleted'; end if;
  delete from public.project_tasks where id = '00000000-0000-4000-8000-000000630301';
  if found then raise exception 'FAIL: a task of a finished project was deleted'; end if;
  update public.projects set title = 'D edited' where id = '00000000-0000-4000-8000-000000630003';
  if found then raise exception 'FAIL: a finished project was edited'; end if;
  delete from public.projects where id = '00000000-0000-4000-8000-000000630003';
  if found then raise exception 'FAIL: a finished project was deleted'; end if;
  delete from public.project_tasks where id = '00000000-0000-4000-8000-000000630102';
  if found then raise exception 'FAIL: A deleted B''s task'; end if;
  if public.can_delete_task('00000000-0000-4000-8000-000000630105') then
    raise exception 'FAIL: a task with a teammate''s text counts as deletable';
  end if;
  delete from public.project_tasks where id = '00000000-0000-4000-8000-000000630105';
  if found then raise exception 'FAIL: A deleted a task holding B''s text'; end if;
  update public.project_tasks set owner_id = '00000000-0000-4000-8000-0000000063a1'
  where id = '00000000-0000-4000-8000-000000630105';
  delete from public.project_tasks where id = '00000000-0000-4000-8000-000000630105';
  if found then raise exception 'FAIL: claiming a task let A delete B''s text'; end if;
  delete from public.project_tasks where id = '00000000-0000-4000-8000-000000630103';
  if not found then raise exception 'FAIL: nobody''s task should be deletable by the team'; end if;
  delete from public.project_tasks where id = '00000000-0000-4000-8000-000000630101';
  if not found then raise exception 'FAIL: A could not delete their own task'; end if;
  if public.can_delete_project('00000000-0000-4000-8000-000000630001') then
    raise exception 'FAIL: a project with a teammate''s work counts as deletable';
  end if;
  delete from public.projects where id = '00000000-0000-4000-8000-000000630001';
  if found then raise exception 'FAIL: A deleted a project with B''s work in it'; end if;
  delete from public.projects where id = '00000000-0000-4000-8000-000000630004';
  if found then raise exception 'FAIL: A deleted a project from the class''s list'; end if;
end $$;
reset role;
do $$
declare
  a constant uuid := '00000000-0000-4000-8000-0000000063a1';
  b constant uuid := '00000000-0000-4000-8000-0000000063b2';
  q constant uuid := '00000000-0000-4000-8000-000000630002';
begin
  if not public.can_delete_project(q) then raise exception 'FAIL: A''s own project should be deletable'; end if;
  insert into public.project_checkins (project_id, user_id, round_start, snapshot) values (q, b, '2026-12-01', '[]'::jsonb);
  if public.can_delete_project(q) then raise exception 'FAIL: B''s check-in should keep the project'; end if;
  delete from public.project_checkins where project_id = q;
  insert into public.meeting_polls (project_id, created_by, title, duration_minutes) values (q, b, 'M', 60);
  if public.can_delete_project(q) then raise exception 'FAIL: B''s poll should keep the project'; end if;
  delete from public.meeting_polls where project_id = q;
  insert into public.project_links (project_id, added_by, title, url) values (q, b, 'L', 'https://example.com/');
  if public.can_delete_project(q) then raise exception 'FAIL: B''s link should keep the project'; end if;
  delete from public.project_links where project_id = q;
  insert into public.project_tasks (id, project_id, title, metric, input_mode) values
    ('00000000-0000-4000-8000-000000630202', q, 'q2', 'characters', 'document');
  insert into public.task_documents (task_id, user_id, content, char_count)
  values ('00000000-0000-4000-8000-000000630202', b, '{"type":"doc"}'::jsonb, 3);
  if public.can_delete_project(q) then raise exception 'FAIL: B''s text should keep the project'; end if;
  delete from public.project_tasks where id = '00000000-0000-4000-8000-000000630202';
end $$;
set local role authenticated;
do $$
begin
  delete from public.projects where id = '00000000-0000-4000-8000-000000630002';
  if not found then raise exception 'FAIL: A could not delete a project only A worked in'; end if;
end $$;
reset role;
insert into public.task_progress (id, task_id, user_id, progress_value) values
  ('00000000-0000-4000-8000-00000063e006', '00000000-0000-4000-8000-000000630102', '00000000-0000-4000-8000-0000000063a1', 1);
do $$ begin
  delete from public.pairing_members where user_id = '00000000-0000-4000-8000-0000000063a1';
end $$;
set local role authenticated;
do $$
begin
  update public.task_progress set progress_value = 9 where id = '00000000-0000-4000-8000-00000063e006';
  if found then raise exception 'FAIL: someone who left changed the team''s numbers'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000063b2","role":"authenticated"}', true);
set local role authenticated;
select public.delete_my_account();
reset role;
do $$
begin
  if exists (select 1 from public.task_progress where user_id = '00000000-0000-4000-8000-0000000063b2')
     or exists (select 1 from public.task_documents where user_id = '00000000-0000-4000-8000-0000000063b2') then
    raise exception 'FAIL: deleting an account left its progress or text behind';
  end if;
end $$;
set local role anon;
do $$
begin
  begin
    perform public.can_delete_task('00000000-0000-4000-8000-000000630102');
    raise exception 'FAIL: anon may call can_delete_task';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.can_delete_project('00000000-0000-4000-8000-000000630001');
    raise exception 'FAIL: anon may call can_delete_project';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.can_correct_progress('00000000-0000-4000-8000-000000630102');
    raise exception 'FAIL: anon may call can_correct_progress';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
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
select 'dry run passed: 0063 with 2 tests' as result;
rollback;
