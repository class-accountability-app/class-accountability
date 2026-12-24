-- =============================================================================
-- dry61.sql — dry run of 0061 with tests
-- =============================================================================
-- Paste this whole file into the Supabase dashboard's SQL editor and run it.
-- It is ONE transaction that ends in ROLLBACK: nothing is kept. Success is the
-- final row: result = 'dry run passed: 0061 with 3 tests'. A failure
-- shows 'FAIL: ...' instead.
-- Made from the migrations and rls_project_report, rls_teacher_board, rls_task_done_at (each without its own begin/rollback;
-- comment lines left out, each rolled
-- back to a savepoint, so tests can use the same made-up users). Regenerate it if any of those files change.
-- =============================================================================
begin;
set local lock_timeout = '10s';
create or replace function public.organizer_finished_projects(p_class uuid)
returns table (
  team_no integer,
  team_name text,
  project_id uuid,
  project_title text,
  finished_at timestamptz
)
language sql
security definer
set search_path = ''
stable
as $$
  with pods as (
    select p.id, p.name, row_number() over (order by p.created_at, p.id)::integer as team_no
    from public.pairings p
    where p.class_id = p_class and p.status = 'active'
      and public.is_class_organizer(p_class)
  )
  select pods.team_no, pods.name, pr.id, pr.title, pr.finished_at
  from pods
  join public.projects pr on pr.pairing_id = pods.id and pr.status = 'done'
  order by pr.finished_at desc nulls last, pods.team_no, pr.id
  limit 200;
$$;
create or replace function public.organizer_project_report(p_project uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  proj  public.projects;
  pod   public.pairings;
  since timestamptz := private.teacher_view_since();
begin
  select * into proj from public.projects where id = p_project;
  if proj.id is null then
    return null;
  end if;
  select * into pod from public.pairings where id = proj.pairing_id;
  if pod.id is null or not public.is_class_organizer(pod.class_id) then
    return null;
  end if;
  return jsonb_build_object(
    'class_id', pod.class_id,
    'class_name', (select c.name from public.classes c where c.id = pod.class_id),
    'finished_at', proj.finished_at,
    'tasks', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'title', t.title,
        'owner', (select pf.display_name from public.profiles pf where pf.id = t.owner_id),
        'metric', t.metric, 'unit', t.unit, 'target_amount', t.target_amount,
        'status', t.status, 'due', t.due,
        'done_on', case when t.status = 'done' and t.done_at is not null
                        then (t.done_at at time zone 'Asia/Tokyo')::date end,
        'total', case when t.metric = 'status' then null
                      else (select coalesce(sum(tp.progress_value), 0)
                            from public.task_progress tp where tp.task_id = t.id) end
      ) order by t.position, t.created_at, t.id), '[]'::jsonb)
      from public.project_tasks t where t.project_id = proj.id),
    'members', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', pf.display_name,
        'tasks_owned', (select count(*)::integer from public.project_tasks t
                        where t.project_id = proj.id and t.owner_id = pm.user_id),
        'tasks_done', (select count(*)::integer from public.project_tasks t
                       where t.project_id = proj.id and t.owner_id = pm.user_id and t.status = 'done'),
        'checkins', (select count(*)::integer from public.project_checkins pc
                     where pc.project_id = proj.id and pc.user_id = pm.user_id and pc.created_at >= since)
      ) order by pf.display_name, pm.user_id), '[]'::jsonb)
      from public.pairing_members pm
      join public.profiles pf on pf.id = pm.user_id
      where pm.pairing_id = pod.id),
    'checkins_total', (
      select count(*)::integer from public.project_checkins pc
      where pc.project_id = proj.id and pc.created_at >= since),
    'checkins_since', since,
    'meetings_held', (
      select coalesce(jsonb_agg(jsonb_build_object('title', m.title, 'starts_at', m.starts_at)
                                order by m.starts_at), '[]'::jsonb)
      from (
        select mp.title, o.starts_at
        from public.meeting_polls mp
        join public.meeting_poll_options o on o.id = mp.chosen_option_id
        where mp.project_id = proj.id and mp.status = 'confirmed' and o.starts_at <= now()
        order by o.starts_at
        limit 100
      ) m)
  );
end;
$$;
revoke execute on function public.organizer_finished_projects(uuid) from public, anon;
revoke execute on function public.organizer_project_report(uuid) from public, anon;
grant execute on function public.organizer_finished_projects(uuid) to authenticated;
grant execute on function public.organizer_project_report(uuid) to authenticated;
select 'rls_project_report';
savepoint one_test;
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
insert into public.project_tasks (id, project_id, title, owner_id, metric, unit, target_amount, status, due) values
  ('00000000-0000-4000-8000-000000610101', '00000000-0000-4000-8000-000000610001', 'Slides',
   '00000000-0000-4000-8000-0000000061a1', 'count', 'slides', 10, 'doing', date '2026-01-05'),
  ('00000000-0000-4000-8000-000000610102', '00000000-0000-4000-8000-000000610001', 'Script',
   '00000000-0000-4000-8000-0000000061b2', 'status', null, null, 'todo', date '2026-01-05');
insert into public.task_progress (task_id, user_id, progress_value, note) values
  ('00000000-0000-4000-8000-000000610101', '00000000-0000-4000-8000-0000000061a1', 4, 'PRIVATE-MEMO');
update public.project_tasks set status = 'done' where id = '00000000-0000-4000-8000-000000610101';
insert into public.project_checkins (project_id, user_id, round_start, note, snapshot, created_at) values
  ('00000000-0000-4000-8000-000000610001', '00000000-0000-4000-8000-0000000061a1', date '2026-11-01',
   'OLD-NOTE', '[]'::jsonb, private.teacher_view_since() - interval '1 day'),
  ('00000000-0000-4000-8000-000000610001', '00000000-0000-4000-8000-0000000061a1', date '2026-11-20',
   'NOTE-1', '[]'::jsonb, private.teacher_view_since() + interval '1 day'),
  ('00000000-0000-4000-8000-000000610001', '00000000-0000-4000-8000-0000000061a1', date '2026-11-24',
   'NOTE-2', '[]'::jsonb, private.teacher_view_since() + interval '5 days');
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
  if public.organizer_project_report('00000000-0000-4000-8000-000000610002') is null then
    raise exception 'FAIL: the organizer should read the report of an active project';
  end if;
  if exists (select 1 from public.project_tasks) or exists (select 1 from public.project_checkins)
     or exists (select 1 from public.meeting_polls) then
    raise exception 'FAIL: the organizer must not read the team''s tables directly';
  end if;
end $$;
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
do $$
begin
  if public.organizer_project_report('00000000-0000-4000-8000-0000000061ff') is not null then
    raise exception 'FAIL: an unknown project should give null';
  end if;
end $$;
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
rollback to savepoint one_test;
select 'rls_teacher_board';
savepoint one_test;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000046a1', 'rls-test-ta@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000046b2', 'rls-test-tb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000046e5', 'rls-test-to@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000046e6', 'rls-test-tp@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000046f6', 'rls-test-tx@andrew.ac.jp', 'authenticated', 'authenticated');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000046c1a5', 'RLS test class K', 'Test', 'test', '00000000-0000-4000-8000-0000000046e5'),
  ('00000000-0000-4000-8000-00000046c2a5', 'RLS test class K2', 'Test', 'test', '00000000-0000-4000-8000-0000000046e6');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000046a1', '00000000-0000-4000-8000-00000046c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000046b2', '00000000-0000-4000-8000-00000046c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000046f6', '00000000-0000-4000-8000-00000046c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000046e5', '00000000-0000-4000-8000-00000046c1a5', 'organizer'),
  ('00000000-0000-4000-8000-0000000046e6', '00000000-0000-4000-8000-00000046c2a5', 'organizer')
on conflict (user_id, class_id) do nothing;
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000046f1', '00000000-0000-4000-8000-00000046c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000046f1', '00000000-0000-4000-8000-0000000046a1'),
  ('00000000-0000-4000-8000-0000000046f1', '00000000-0000-4000-8000-0000000046b2');
insert into public.projects (id, pairing_id, title, created_by) values
  ('00000000-0000-4000-8000-000000460001', '00000000-0000-4000-8000-0000000046f1', 'J',
   '00000000-0000-4000-8000-0000000046a1');
insert into public.project_tasks (id, project_id, title, owner_id, metric, unit, target_amount, status) values
  ('00000000-0000-4000-8000-000000460101', '00000000-0000-4000-8000-000000460001', 'Slides',
   '00000000-0000-4000-8000-0000000046a1', 'count', 'slides', 10, 'doing');
insert into public.task_progress (task_id, user_id, progress_value, note) values
  ('00000000-0000-4000-8000-000000460101', '00000000-0000-4000-8000-0000000046a1', 5, 'PRIVATE-MEMO');
insert into public.project_links (project_id, title, url, added_by) values
  ('00000000-0000-4000-8000-000000460001', 'Shared folder', 'https://example.com/folder',
   '00000000-0000-4000-8000-0000000046a1');
insert into public.project_checkins (project_id, user_id, round_start, note, snapshot, created_at) values
  ('00000000-0000-4000-8000-000000460001', '00000000-0000-4000-8000-0000000046a1', date '2026-11-01',
   'OLD-NOTE', '[]'::jsonb, private.teacher_view_since() - interval '1 day'),
  ('00000000-0000-4000-8000-000000460001', '00000000-0000-4000-8000-0000000046b2', date '2026-11-20',
   'NEW-NOTE', '[{"task_id":"00000000-0000-4000-8000-000000460101","title":"Slides","total":5}]'::jsonb,
   private.teacher_view_since() + interval '1 day');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000046e5","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  b jsonb;
  r record;
begin
  select * into r from public.organizer_class_teams('00000000-0000-4000-8000-00000046c1a5');
  if r.project_id is distinct from '00000000-0000-4000-8000-000000460001'::uuid or r.team_no <> 1 then
    raise exception 'FAIL: the organizer should list team 1 with project J: %', r;
  end if;
  b := public.organizer_team_board('00000000-0000-4000-8000-000000460001');
  if b is null or b->'project'->>'title' <> 'J' or jsonb_array_length(b->'team'->'members') <> 2 then
    raise exception 'FAIL: the organizer should read the board: %', b;
  end if;
  if (b->'tasks'->0->>'total')::numeric <> 5 or b->'tasks'->0->>'owner' is null then
    raise exception 'FAIL: the board should show the task''s owner and total: %', b->'tasks';
  end if;
  if jsonb_array_length(b->'checkins') <> 1 or b->'checkins'->0->>'note' <> 'NEW-NOTE' then
    raise exception 'FAIL: only check-ins made after the view began are shown: %', b->'checkins';
  end if;
  if jsonb_array_length(b->'links') <> 1 then
    raise exception 'FAIL: the board should show the team''s links';
  end if;
  if b::text like '%OLD-NOTE%' or b::text like '%PRIVATE-MEMO%' or b::text like '%@andrew.ac.jp%'
     or b::text like '%0000000046a1%' then
    raise exception 'FAIL: the board leaked an old note, a memo, an email or a user id';
  end if;
  if exists (select 1 from public.project_tasks) or exists (select 1 from public.project_checkins)
     or exists (select 1 from public.task_progress) or exists (select 1 from public.project_links) then
    raise exception 'FAIL: the organizer must not read the team''s tables directly';
  end if;
  update public.project_tasks set title = 'hacked' where id = '00000000-0000-4000-8000-000000460101';
  if found then raise exception 'FAIL: the organizer must not edit a task'; end if;
end $$;
do $$
declare
  u text;
begin
  foreach u in array array['00000000-0000-4000-8000-0000000046e6', '00000000-0000-4000-8000-0000000046a1',
                           '00000000-0000-4000-8000-0000000046f6'] loop
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', u), true);
    if public.organizer_team_board('00000000-0000-4000-8000-000000460001') is not null then
      raise exception 'FAIL: % must not read the teacher''s board', u;
    end if;
    if exists (select 1 from public.organizer_class_teams('00000000-0000-4000-8000-00000046c1a5')) then
      raise exception 'FAIL: % must not list the class''s teams', u;
    end if;
  end loop;
end $$;
reset role;
set local role anon;
do $$
begin
  begin
    perform public.organizer_team_board('00000000-0000-4000-8000-000000460001');
    raise exception 'FAIL: anon must not run organizer_team_board';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.organizer_class_teams('00000000-0000-4000-8000-00000046c1a5');
    raise exception 'FAIL: anon must not run organizer_class_teams';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
rollback to savepoint one_test;
select 'rls_task_done_at';
savepoint one_test;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000044a1', 'rls-test-dna@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000044b2', 'rls-test-dnb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000044c3', 'rls-test-dnc@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000044e5', 'rls-test-dno@andrew.ac.jp', 'authenticated', 'authenticated');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000044c1a5', 'RLS test class K', 'Test', 'test', '00000000-0000-4000-8000-0000000044e5');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000044a1', '00000000-0000-4000-8000-00000044c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000044b2', '00000000-0000-4000-8000-00000044c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000044c3', '00000000-0000-4000-8000-00000044c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000044e5', '00000000-0000-4000-8000-00000044c1a5', 'organizer');
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000044f1', '00000000-0000-4000-8000-00000044c1a5'),
  ('00000000-0000-4000-8000-0000000044f2', '00000000-0000-4000-8000-00000044c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000044f1', '00000000-0000-4000-8000-0000000044a1'),
  ('00000000-0000-4000-8000-0000000044f1', '00000000-0000-4000-8000-0000000044b2'),
  ('00000000-0000-4000-8000-0000000044f2', '00000000-0000-4000-8000-0000000044c3');
insert into public.projects (id, pairing_id, title) values
  ('00000000-0000-4000-8000-00000044a0b1', '00000000-0000-4000-8000-0000000044f1', 'P1');
insert into public.project_tasks (id, project_id, title, owner_id, status) values
  ('00000000-0000-4000-8000-0000000044d1', '00000000-0000-4000-8000-00000044a0b1', 'T1', '00000000-0000-4000-8000-0000000044a1', 'todo'),
  ('00000000-0000-4000-8000-0000000044d2', '00000000-0000-4000-8000-00000044a0b1', 'T2', '00000000-0000-4000-8000-0000000044b2', 'done');
do $$
begin
  if (select done_at from public.project_tasks where id = '00000000-0000-4000-8000-0000000044d1') is not null then
    raise exception 'FAIL: an open task must have no done_at';
  end if;
  if (select done_at from public.project_tasks where id = '00000000-0000-4000-8000-0000000044d2') is null then
    raise exception 'FAIL: a task inserted as done should be stamped';
  end if;
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000044a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  stamped timestamptz;
begin
  update public.project_tasks set done_at = now() - interval '9 days'
  where id = '00000000-0000-4000-8000-0000000044d1';
  if (select done_at from public.project_tasks where id = '00000000-0000-4000-8000-0000000044d1') is not null then
    raise exception 'FAIL: a client must not set done_at on an open task';
  end if;
  update public.project_tasks set status = 'done', done_at = now() - interval '9 days'
  where id = '00000000-0000-4000-8000-0000000044d1';
  select done_at into stamped from public.project_tasks where id = '00000000-0000-4000-8000-0000000044d1';
  if stamped is null or stamped < now() - interval '1 minute' then
    raise exception 'FAIL: finishing should stamp the server''s time, got %', stamped;
  end if;
  update public.project_tasks set title = 'T1 renamed', done_at = now() - interval '9 days'
  where id = '00000000-0000-4000-8000-0000000044d1';
  if (select done_at from public.project_tasks where id = '00000000-0000-4000-8000-0000000044d1') is distinct from stamped then
    raise exception 'FAIL: done_at must not move while the task stays done';
  end if;
  update public.project_tasks set status = 'doing' where id = '00000000-0000-4000-8000-0000000044d1';
  if (select done_at from public.project_tasks where id = '00000000-0000-4000-8000-0000000044d1') is not null then
    raise exception 'FAIL: reopening a task should clear done_at';
  end if;
  update public.project_tasks set status = 'done' where id = '00000000-0000-4000-8000-0000000044d1';
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000044b2","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if (select count(*) from public.project_tasks where done_at is not null) <> 2 then
    raise exception 'FAIL: B should read when the team''s tasks were finished';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000044c3","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if (select count(*) from public.project_tasks where project_id = '00000000-0000-4000-8000-00000044a0b1') <> 0 then
    raise exception 'FAIL: C must not read another team''s tasks or their times';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000044a1","role":"authenticated"}', true);
set local role authenticated;
select public.finish_project('00000000-0000-4000-8000-00000044a0b1');
do $$
begin
  begin
    update public.project_tasks set status = 'doing' where id = '00000000-0000-4000-8000-0000000044d1';
    raise exception 'FAIL: a finished project''s task must not be reopened';
  exception when sqlstate 'SP016' then null;
  end;
  update public.project_tasks set owner_id = null where id = '00000000-0000-4000-8000-0000000044d1';
  if (select done_at from public.project_tasks where id = '00000000-0000-4000-8000-0000000044d1') is null then
    raise exception 'FAIL: unassigning must keep done_at';
  end if;
end $$;
reset role;
rollback to savepoint one_test;
select 'dry run passed: 0061 with 3 tests' as result;
rollback;
