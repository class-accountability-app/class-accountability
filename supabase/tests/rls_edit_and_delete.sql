-- =============================================================================
-- rls_edit_and_delete.sql — tests for 0063 (editing and deleting tasks,
-- projects and progress entries)
-- =============================================================================
-- ONE transaction that ends in ROLLBACK, like the other files here.
-- Success is the final row: result = 'all RLS tests passed'.
--
-- Cast (all @andrew.ac.jp): A, B teammates in team F; X a classmate in no
-- team; O the organizer.
-- Projects of F: P (A's, B has logged in it), Q (A's, only A's work), D (a
-- finished one), G (from the class's list).
-- Tasks of P: ta (A's), tb (B's), tn (nobody's), tl (A's, counted from a
-- Google file), tw (nobody's, holding text B wrote).
-- =============================================================================

begin;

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

-- =============================================================================
-- As X (a classmate) and O (the organizer): nothing
-- =============================================================================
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

-- =============================================================================
-- As B (teammate)
-- =============================================================================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000063b2","role":"authenticated"}', true);
do $$
begin
  -- Edits A's task and the project, as before.
  update public.project_tasks set title = 'ta edited', target_amount = 12, due = '2030-01-01'
  where id = '00000000-0000-4000-8000-000000630101';
  if not found then raise exception 'FAIL: a teammate should be able to edit a task'; end if;
  update public.projects set title = 'P edited', checkin_every_days = 5 where id = '00000000-0000-4000-8000-000000630001';
  if not found then raise exception 'FAIL: a teammate should be able to edit the project'; end if;

  -- Not A's task, not A's entries, not a project A started.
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

  -- The text in tw is B's own, and nobody owns the task: B may delete it.
  if not public.can_delete_task('00000000-0000-4000-8000-000000630105') then
    raise exception 'FAIL: the writer should be able to delete an unowned task with their own text';
  end if;
end $$;

-- =============================================================================
-- As A
-- =============================================================================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000063a1","role":"authenticated"}', true);
do $$
begin
  -- My own entry: amount and memo, then gone.
  update public.task_progress set progress_value = 2, note = 'fixed' where id = '00000000-0000-4000-8000-00000063e001';
  if not found then raise exception 'FAIL: A could not correct their own entry'; end if;
  begin
    update public.task_progress set progress_value = 0 where id = '00000000-0000-4000-8000-00000063e001';
    raise exception 'FAIL: an entry was corrected to 0';
  exception when check_violation then null;
  end;
  delete from public.task_progress where id = '00000000-0000-4000-8000-00000063e001';
  if not found then raise exception 'FAIL: A could not delete their own entry'; end if;

  -- Counted from a Google file: the older entry stays as it is.
  if public.can_correct_progress('00000000-0000-4000-8000-000000630104') then
    raise exception 'FAIL: an entry on a linked task counts as correctable';
  end if;
  update public.task_progress set progress_value = 1 where id = '00000000-0000-4000-8000-00000063e003';
  if found then raise exception 'FAIL: an entry changed while its task is counted from Google'; end if;
  delete from public.task_progress where id = '00000000-0000-4000-8000-00000063e003';
  if found then raise exception 'FAIL: an entry was deleted while its task is counted from Google'; end if;

  -- A finished project: nothing is edited or deleted.
  delete from public.task_progress where id = '00000000-0000-4000-8000-00000063e004';
  if found then raise exception 'FAIL: an entry of a finished project was deleted'; end if;
  delete from public.project_tasks where id = '00000000-0000-4000-8000-000000630301';
  if found then raise exception 'FAIL: a task of a finished project was deleted'; end if;
  update public.projects set title = 'D edited' where id = '00000000-0000-4000-8000-000000630003';
  if found then raise exception 'FAIL: a finished project was edited'; end if;
  delete from public.projects where id = '00000000-0000-4000-8000-000000630003';
  if found then raise exception 'FAIL: a finished project was deleted'; end if;

  -- Tasks: not B's, not the one with B's text; mine and nobody's, yes.
  delete from public.project_tasks where id = '00000000-0000-4000-8000-000000630102';
  if found then raise exception 'FAIL: A deleted B''s task'; end if;
  if public.can_delete_task('00000000-0000-4000-8000-000000630105') then
    raise exception 'FAIL: a task with a teammate''s text counts as deletable';
  end if;
  delete from public.project_tasks where id = '00000000-0000-4000-8000-000000630105';
  if found then raise exception 'FAIL: A deleted a task holding B''s text'; end if;
  -- Taking the task over doesn't help: the text is still B's.
  update public.project_tasks set owner_id = '00000000-0000-4000-8000-0000000063a1'
  where id = '00000000-0000-4000-8000-000000630105';
  delete from public.project_tasks where id = '00000000-0000-4000-8000-000000630105';
  if found then raise exception 'FAIL: claiming a task let A delete B''s text'; end if;
  delete from public.project_tasks where id = '00000000-0000-4000-8000-000000630103';
  if not found then raise exception 'FAIL: nobody''s task should be deletable by the team'; end if;
  delete from public.project_tasks where id = '00000000-0000-4000-8000-000000630101';
  if not found then raise exception 'FAIL: A could not delete their own task'; end if;

  -- Projects: P has B's work, G is the class's; Q is only A's.
  if public.can_delete_project('00000000-0000-4000-8000-000000630001') then
    raise exception 'FAIL: a project with a teammate''s work counts as deletable';
  end if;
  delete from public.projects where id = '00000000-0000-4000-8000-000000630001';
  if found then raise exception 'FAIL: A deleted a project with B''s work in it'; end if;
  delete from public.projects where id = '00000000-0000-4000-8000-000000630004';
  if found then raise exception 'FAIL: A deleted a project from the class''s list'; end if;
end $$;

-- One thing at a time from B is enough to keep Q.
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

-- After leaving the team, my old entry there is out of reach.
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

-- Deleting an account still takes its rows, whatever the policies say.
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

-- Logged out: may not even ask.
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

select 'all RLS tests passed' as result;
rollback;
