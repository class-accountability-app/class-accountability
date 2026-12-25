-- =============================================================================
-- rls_project_report.sql — tests for 0061 (the organizer's end-of-project report)
-- =============================================================================
-- ONE transaction that ends in ROLLBACK, like the other files here.
-- Success is the final row: result = 'all RLS tests passed'.
--
-- Cast (all @andrew.ac.jp): O organizer of K; P organizer of another class K2;
-- A, B students of K in team F; X a student of K in no team.
-- F has a finished project J (two tasks, check-ins, a meeting held) and an
-- active project J2.
-- =============================================================================

begin;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000061a1', 'rls-test-ra@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000061b2', 'rls-test-rb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000061e5', 'rls-test-ro@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000061e6', 'rls-test-rp@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000061f6', 'rls-test-rx@andrew.ac.jp', 'authenticated', 'authenticated');

insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000061c1a5', 'RLS test class K', 'Test', 'test', '00000000-0000-4000-8000-0000000061e5'),
  ('00000000-0000-4000-8000-00000061c2a5', 'RLS test class K2', 'Test', 'test', '00000000-0000-4000-8000-0000000061e6');

insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000061a1', '00000000-0000-4000-8000-00000061c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000061b2', '00000000-0000-4000-8000-00000061c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000061f6', '00000000-0000-4000-8000-00000061c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000061e5', '00000000-0000-4000-8000-00000061c1a5', 'organizer'),
  ('00000000-0000-4000-8000-0000000061e6', '00000000-0000-4000-8000-00000061c2a5', 'organizer')
on conflict (user_id, class_id) do nothing;

-- Two members with the same display name: the report must count them apart.
update public.profiles set display_name = 'Same name'
where id in ('00000000-0000-4000-8000-0000000061a1', '00000000-0000-4000-8000-0000000061b2');

insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000061f1', '00000000-0000-4000-8000-00000061c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000061f1', '00000000-0000-4000-8000-0000000061a1'),
  ('00000000-0000-4000-8000-0000000061f1', '00000000-0000-4000-8000-0000000061b2');

insert into public.projects (id, pairing_id, title, created_by) values
  ('00000000-0000-4000-8000-000000610001', '00000000-0000-4000-8000-0000000061f1', 'J',
   '00000000-0000-4000-8000-0000000061a1'),
  ('00000000-0000-4000-8000-000000610002', '00000000-0000-4000-8000-0000000061f1', 'J2',
   '00000000-0000-4000-8000-0000000061a1');

-- A's task was due long ago and is finished now (late); B's is still to do.
insert into public.project_tasks (id, project_id, title, owner_id, metric, unit, target_amount, status, due) values
  ('00000000-0000-4000-8000-000000610101', '00000000-0000-4000-8000-000000610001', 'Slides',
   '00000000-0000-4000-8000-0000000061a1', 'count', 'slides', 10, 'doing', date '2026-01-05'),
  ('00000000-0000-4000-8000-000000610102', '00000000-0000-4000-8000-000000610001', 'Script',
   '00000000-0000-4000-8000-0000000061b2', 'status', null, null, 'todo', date '2026-01-05');
insert into public.task_progress (task_id, user_id, progress_value, note) values
  ('00000000-0000-4000-8000-000000610101', '00000000-0000-4000-8000-0000000061a1', 4, 'PRIVATE-MEMO');
update public.project_tasks set status = 'done' where id = '00000000-0000-4000-8000-000000610101';

-- A: one check-in from before the teacher's view began (not counted), two after.
insert into public.project_checkins (project_id, user_id, round_start, note, snapshot, created_at) values
  ('00000000-0000-4000-8000-000000610001', '00000000-0000-4000-8000-0000000061a1', date '2026-11-01',
   'OLD-NOTE', '[]'::jsonb, private.teacher_view_since() - interval '1 day'),
  ('00000000-0000-4000-8000-000000610001', '00000000-0000-4000-8000-0000000061a1', date '2026-11-20',
   'NOTE-1', '[]'::jsonb, private.teacher_view_since() + interval '1 day'),
  ('00000000-0000-4000-8000-000000610001', '00000000-0000-4000-8000-0000000061a1', date '2026-11-24',
   'NOTE-2', '[]'::jsonb, private.teacher_view_since() + interval '5 days');

-- A meeting that took place, one that is still to come, and an open poll.
insert into public.meeting_polls (id, project_id, created_by, title, status) values
  ('00000000-0000-4000-8000-000000610201', '00000000-0000-4000-8000-000000610001',
   '00000000-0000-4000-8000-0000000061a1', 'Kickoff', 'open'),
  ('00000000-0000-4000-8000-000000610202', '00000000-0000-4000-8000-000000610001',
   '00000000-0000-4000-8000-0000000061a1', 'Rehearsal', 'open'),
  ('00000000-0000-4000-8000-000000610203', '00000000-0000-4000-8000-000000610001',
   '00000000-0000-4000-8000-0000000061a1', 'Still voting', 'open');
insert into public.meeting_poll_options (id, poll_id, starts_at) values
  ('00000000-0000-4000-8000-000000610301', '00000000-0000-4000-8000-000000610201', now() - interval '3 days'),
  ('00000000-0000-4000-8000-000000610302', '00000000-0000-4000-8000-000000610202', now() + interval '3 days');
update public.meeting_polls set status = 'confirmed', chosen_option_id = '00000000-0000-4000-8000-000000610301'
where id = '00000000-0000-4000-8000-000000610201';
update public.meeting_polls set status = 'confirmed', chosen_option_id = '00000000-0000-4000-8000-000000610302'
where id = '00000000-0000-4000-8000-000000610202';

update public.projects set status = 'done', finished_at = now()
where id = '00000000-0000-4000-8000-000000610001';

-- As O (organizer of K): the finished project is listed and the report adds up.
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000061e5","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  r jsonb;
  n integer;
  fp record;
begin
  select count(*) into n from public.organizer_finished_projects('00000000-0000-4000-8000-00000061c1a5');
  select * into fp from public.organizer_finished_projects('00000000-0000-4000-8000-00000061c1a5');
  if n <> 1 or fp.project_id is distinct from '00000000-0000-4000-8000-000000610001'::uuid
     or fp.team_no <> 1 or fp.finished_at is null then
    raise exception 'FAIL: the organizer should list only the finished project J of team 1: % (% rows)', fp, n;
  end if;

  r := public.organizer_project_report('00000000-0000-4000-8000-000000610001');
  if r is null or (r->>'class_id')::uuid <> '00000000-0000-4000-8000-00000061c1a5'
     or r->>'class_name' <> 'RLS test class K' then
    raise exception 'FAIL: the organizer should read the report with its class: %', r;
  end if;
  if jsonb_array_length(r->'tasks') <> 2 or r->'tasks'->0->>'title' <> 'Slides'
     or (r->'tasks'->0->>'total')::numeric <> 4 or (r->'tasks'->0->>'done_on')::date is null
     or r->'tasks'->1->>'done_on' is not null or r->'tasks'->1->>'total' is not null then
    raise exception 'FAIL: tasks should have totals and a done day only once done: %', r->'tasks';
  end if;
  -- Ordered by name then user id: A (…61a1) first, B second, though both are "Same name".
  if jsonb_array_length(r->'members') <> 2
     or (r->'members'->0->>'tasks_owned')::int <> 1 or (r->'members'->0->>'tasks_done')::int <> 1
     or (r->'members'->0->>'checkins')::int <> 2
     or (r->'members'->1->>'tasks_owned')::int <> 1 or (r->'members'->1->>'tasks_done')::int <> 0
     or (r->'members'->1->>'checkins')::int <> 0 then
    raise exception 'FAIL: members with the same name must be counted apart: %', r->'members';
  end if;
  if (r->>'checkins_total')::int <> 2 then
    raise exception 'FAIL: check-ins before the teacher''s view must not count: %', r->>'checkins_total';
  end if;
  if jsonb_array_length(r->'meetings_held') <> 1 or r->'meetings_held'->0->>'title' <> 'Kickoff' then
    raise exception 'FAIL: only confirmed meetings that took place count as held: %', r->'meetings_held';
  end if;
  if r::text like '%OLD-NOTE%' or r::text like '%NOTE-1%' or r::text like '%PRIVATE-MEMO%'
     or r::text like '%@andrew.ac.jp%' or r::text like '%0000000061a1%' or r::text like '%0000000061b2%' then
    raise exception 'FAIL: the report leaked a note, a memo, an email or a user id';
  end if;

  -- An active project has a report too (printed mid-project), but isn't listed as finished.
  if public.organizer_project_report('00000000-0000-4000-8000-000000610002') is null then
    raise exception 'FAIL: the organizer should read the report of an active project';
  end if;

  -- Still no direct table access for the organizer.
  if exists (select 1 from public.project_tasks) or exists (select 1 from public.project_checkins)
     or exists (select 1 from public.meeting_polls) then
    raise exception 'FAIL: the organizer must not read the team''s tables directly';
  end if;
end $$;

-- As P (organizer of another class), A (a student of the team) and X (a
-- classmate): no report and no list.
do $$
declare
  u text;
begin
  foreach u in array array['00000000-0000-4000-8000-0000000061e6', '00000000-0000-4000-8000-0000000061a1',
                           '00000000-0000-4000-8000-0000000061f6'] loop
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', u), true);
    if public.organizer_project_report('00000000-0000-4000-8000-000000610001') is not null then
      raise exception 'FAIL: % must not read the report', u;
    end if;
    if exists (select 1 from public.organizer_finished_projects('00000000-0000-4000-8000-00000061c1a5')) then
      raise exception 'FAIL: % must not list the class''s finished projects', u;
    end if;
  end loop;
end $$;

-- An unknown project is simply null.
do $$
begin
  if public.organizer_project_report('00000000-0000-4000-8000-0000000061ff') is not null then
    raise exception 'FAIL: an unknown project should give null';
  end if;
end $$;

-- Logged out.
reset role;
set local role anon;
do $$
begin
  begin
    perform public.organizer_project_report('00000000-0000-4000-8000-000000610001');
    raise exception 'FAIL: anon must not run organizer_project_report';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.organizer_finished_projects('00000000-0000-4000-8000-00000061c1a5');
    raise exception 'FAIL: anon must not run organizer_finished_projects';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
select 'all RLS tests passed' as result;

rollback;
