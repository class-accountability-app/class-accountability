-- =============================================================================
-- rls_leaving_and_reopening.sql — tests for 0075
-- =============================================================================
-- ONE transaction that ends in ROLLBACK, like the other files here.
-- Success is the final row: result = 'all RLS tests passed'.
--
-- Cast (all @andrew.ac.jp): O organizer of K; X organizer of another class L.
-- A, B, C in team F (project P, later Q from the teacher); D alone in team G
-- (project R); N has no team.
--   T1: A's text of 50 characters.   T2: A's text, opened but never written.
--   T3: A's text of 30, which B logs on before A is back.
-- =============================================================================

begin;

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

-- Act as one of them (or as nobody: 'anon').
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

-- =============================================================================
-- 1. A writes, then leaves; B and C go on with the tasks
-- =============================================================================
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

  -- T1: an ordinary task with the count kept, and B can log on it.
  if pg_temp.mode_of('101') <> 'manual' then raise exception 'FAIL: a taken text should become an ordinary task'; end if;
  insert into public.task_progress (task_id, user_id, progress_value, source, client_id)
  values (t1, '00000000-0000-4000-8000-0000000075b2', 50, 'manual', gen_random_uuid());
  if pg_temp.sum_of('101') <> 100 then raise exception 'FAIL: the count should go on from 50'; end if;
  if (select status from public.project_tasks where id = t1) <> 'done' then raise exception 'FAIL: it should be done at its goal'; end if;

  -- The text stays A's: not readable, not deleted with the task, not replaced.
  if exists (select 1 from public.task_documents) or exists (select 1 from public.task_document_versions) then
    raise exception 'FAIL: B can read A''s text';
  end if;
  if public.can_delete_task(t1) then raise exception 'FAIL: B could delete A''s text with the task'; end if;
  begin
    update public.project_tasks set input_mode = 'document' where id = t1;
    raise exception 'FAIL: a task with progress became a document';
  exception when sqlstate 'SP006' then null;
  end;

  -- T2 was never begun: still a text, now B's own.
  if pg_temp.mode_of('102') <> 'document' then raise exception 'FAIL: an empty text should stay one'; end if;
  perform public.save_task_document(t2, 0, '{"type":"doc","content":[]}', 7);
  if pg_temp.sum_of('102') <> 7 then raise exception 'FAIL: B could not write in the empty task'; end if;

  insert into public.task_progress (task_id, user_id, progress_value, source, client_id)
  values ('00000000-0000-4000-8000-000000750103', '00000000-0000-4000-8000-0000000075b2', 5, 'manual', gen_random_uuid());
  -- B hands T1 and T3 back.
  update public.project_tasks set owner_id = null where id in (t1, '00000000-0000-4000-8000-000000750103');
end $$;
reset role;
do $$
begin
  if (select count(*) from public.task_documents where user_id = '00000000-0000-4000-8000-0000000075a1') <> 2 then
    raise exception 'FAIL: A''s two texts should still be there';
  end if;
end $$;

-- A is back (the teacher puts them in again). What B logged on stays ordinary;
-- a text nobody logged on is A's text again.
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

-- =============================================================================
-- 2. Finishing and reopening
-- =============================================================================
do $$
declare
  p constant uuid := '00000000-0000-4000-8000-000000750001';
begin
  perform public.finish_project(p);
  -- Not by writing the status (0033).
  begin
    update public.projects set status = 'active', finished_at = null where id = p;
    if (select status from public.projects where id = p) <> 'done' then raise exception 'FAIL: a student reopened it directly'; end if;
  exception when insufficient_privilege then null;
  end;
end $$;

-- Not D (another team), not the teacher, not logged out.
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

-- B, who didn't finish it, does: everything is as it was, and can go on.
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
  -- Twice does nothing.
  perform public.reopen_project(p);
  perform public.finish_project(p);
end $$;
reset role;

-- A full team (0071): not P, but the teacher's Q.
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

-- =============================================================================
-- 3. The teacher changes teams
-- =============================================================================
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
  -- Nothing changes, nothing is told.
  perform public.organizer_move_student(k, '00000000-0000-4000-8000-0000000075c3', f);
  if pg_temp.note_of('c3') is not null then raise exception 'FAIL: C was told of a move that wasn''t one'; end if;
  -- B and D change places; then D, alone in no team, B alone in G.
  perform public.organizer_swap_students(k, '00000000-0000-4000-8000-0000000075b2', '00000000-0000-4000-8000-0000000075d4');
  if pg_temp.note_of('b2') is distinct from 'stays' or pg_temp.note_of('d4') is distinct from 'stays' then
    raise exception 'FAIL: both who were swapped should be told';
  end if;
  -- B was the last in G: it goes, and that is what B hears, also after the next move.
  perform public.organizer_move_student(k, '00000000-0000-4000-8000-0000000075b2', null);
  if exists (select 1 from public.pairings where id = g) then raise exception 'FAIL: the empty team should be gone'; end if;
  perform public.organizer_move_student(k, '00000000-0000-4000-8000-0000000075b2', f);
  if pg_temp.note_of('b2') is distinct from 'gone' then raise exception 'FAIL: B should hear that the team went'; end if;
  perform public.organizer_create_team(k, null, array['00000000-0000-4000-8000-0000000075f6']::uuid[]);
  if pg_temp.note_of('f6') is distinct from 'none' then raise exception 'FAIL: N was put into a team and should be told'; end if;
  -- The teacher reads none of it, and can't clear it.
  if exists (select 1 from public.my_team_changes()) then raise exception 'FAIL: the teacher reads a student''s note'; end if;
  perform public.seen_team_change(k);
  if pg_temp.note_of('b2') is null then raise exception 'FAIL: the teacher cleared a student''s note'; end if;
  begin
    perform 1 from private.team_changes;
    raise exception 'FAIL: private.team_changes is readable';
  exception when insufficient_privilege then null;
  end;
end $$;

-- B reads only their own, once.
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
  -- Nobody writes one directly.
  begin
    perform private.note_team_change(k, '00000000-0000-4000-8000-0000000075d4', 'gone');
    raise exception 'FAIL: a student wrote a note';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Leaving the class takes the note along.
select pg_temp.act_as('d4');
select public.leave_class('00000000-0000-4000-8000-00000075c001');
reset role;
do $$ begin
  if pg_temp.note_of('d4') is not null then raise exception 'FAIL: D left the class, the note stayed'; end if;
end $$;

select 'all RLS tests passed' as result;
rollback;
