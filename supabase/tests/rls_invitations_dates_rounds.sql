-- =============================================================================
-- rls_invitations_dates_rounds.sql — tests for 0078 (an invitation stays what it
-- is, days that exist, the running round when the rhythm changes, two people who
-- start the project at once, a save that is sent twice, a closed class's calendar)
-- =============================================================================
-- ONE transaction that ends in ROLLBACK, like the other files here.
-- Success is the final row: result = 'all RLS tests passed'.
--
-- Cast (all @andrew.ac.jp):
--   A, B — class K, team F1 (project P)
--   C    — class K, team F2 (project Q, which A must never see)
--   D    — class K, in no team
--   O    — organizer of K and of L
--   E    — a student of class L only
-- =============================================================================

begin;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000078a1', 'rls-test-ida@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000078b2', 'rls-test-idb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000078c3', 'rls-test-idc@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000078d4', 'rls-test-idd@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000078e5', 'rls-test-ide@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000007801', 'rls-test-ido@andrew.ac.jp', 'authenticated', 'authenticated');

insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000078c1a5', 'RLS test class K', 'Test', 'test', '00000000-0000-4000-8000-000000007801'),
  ('00000000-0000-4000-8000-00000078c1a6', 'RLS test class L', 'Test', 'test', '00000000-0000-4000-8000-000000007801');

insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000078a1', '00000000-0000-4000-8000-00000078c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000078b2', '00000000-0000-4000-8000-00000078c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000078c3', '00000000-0000-4000-8000-00000078c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000078d4', '00000000-0000-4000-8000-00000078c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000078e5', '00000000-0000-4000-8000-00000078c1a6', 'student'),
  ('00000000-0000-4000-8000-000000007801', '00000000-0000-4000-8000-00000078c1a5', 'organizer'),
  ('00000000-0000-4000-8000-000000007801', '00000000-0000-4000-8000-00000078c1a6', 'organizer');

insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000078f1', '00000000-0000-4000-8000-00000078c1a5'),
  ('00000000-0000-4000-8000-0000000078f2', '00000000-0000-4000-8000-00000078c1a5');

insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000078f1', '00000000-0000-4000-8000-0000000078a1'),
  ('00000000-0000-4000-8000-0000000078f1', '00000000-0000-4000-8000-0000000078b2'),
  ('00000000-0000-4000-8000-0000000078f2', '00000000-0000-4000-8000-0000000078c3');

insert into public.projects (id, pairing_id, title, start_date, created_by) values
  ('00000000-0000-4000-8000-0000000078e1', '00000000-0000-4000-8000-0000000078f1', 'P', public.tokyo_today() - 5, '00000000-0000-4000-8000-0000000078a1'),
  ('00000000-0000-4000-8000-0000000078e2', '00000000-0000-4000-8000-0000000078f2', 'Q', public.tokyo_today(), '00000000-0000-4000-8000-0000000078c3');

-- =============================================================================
-- 1. An invitation can only be declined from outside
-- =============================================================================

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000078a1","role":"authenticated"}', true);
set local role authenticated;
insert into public.pod_invitations (id, pod_id, class_id, inviter_id, invitee_id, kind) values
  ('00000000-0000-4000-8000-000000078001', '00000000-0000-4000-8000-0000000078f1', '00000000-0000-4000-8000-00000078c1a5',
   '00000000-0000-4000-8000-0000000078a1', '00000000-0000-4000-8000-0000000078d4', 'invite');

do $$
begin
  -- A knows E, a student of another class, from that class's list.
  begin
    insert into public.pod_invitations (pod_id, class_id, inviter_id, invitee_id, kind) values
      ('00000000-0000-4000-8000-0000000078f1', '00000000-0000-4000-8000-00000078c1a6',
       '00000000-0000-4000-8000-0000000078a1', '00000000-0000-4000-8000-0000000078e5', 'invite');
    raise exception 'FAIL: a team invited somebody under another class';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.pod_invitations (pod_id, class_id, inviter_id, invitee_id, kind, status) values
      ('00000000-0000-4000-8000-0000000078f1', '00000000-0000-4000-8000-00000078c1a5',
       '00000000-0000-4000-8000-0000000078a1', '00000000-0000-4000-8000-0000000078d4', 'invite', 'accepted');
    raise exception 'FAIL: an invitation was sent with an answer in it';
  exception when insufficient_privilege then null; end;
end;
$$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000078d4","role":"authenticated"}', true);
do $$
declare
  col text;
  n integer;
begin
  -- The hole: D puts the other team into their own invitation.
  foreach col in array array['pod_id', 'class_id', 'invitee_id', 'inviter_id', 'id'] loop
    begin
      execute format('update public.pod_invitations set %I = %L where id = %L', col,
                     '00000000-0000-4000-8000-0000000078f2', '00000000-0000-4000-8000-000000078001');
      raise exception 'FAIL: % of an invitation was changed by the person invited', col;
    exception when insufficient_privilege then null; end;
  end loop;
  begin
    update public.pod_invitations set kind = 'request' where id = '00000000-0000-4000-8000-000000078001';
    raise exception 'FAIL: an invitation became a request';
  exception when insufficient_privilege then null; end;
  begin
    update public.pod_invitations set status = 'accepted' where id = '00000000-0000-4000-8000-000000078001';
    raise exception 'FAIL: an invitation was accepted without the function';
  exception when insufficient_privilege then null; end;

  perform public.accept_pod_invitation('00000000-0000-4000-8000-000000078001');
  if not exists (select 1 from public.pairing_members
                 where pairing_id = '00000000-0000-4000-8000-0000000078f1' and user_id = auth.uid()) then
    raise exception 'FAIL: accepting no longer puts the person in the team';
  end if;
  if exists (select 1 from public.projects where id = '00000000-0000-4000-8000-0000000078e2') then
    raise exception 'FAIL: D reads the project of a team they are not in';
  end if;
  update public.pod_invitations set status = 'declined' where id = '00000000-0000-4000-8000-000000078001';
  get diagnostics n = row_count;
  if n <> 0 then
    raise exception 'FAIL: an accepted invitation was declined afterwards';
  end if;
end;
$$;

-- Declining still works, for an invitation and for a request.
reset role;
do $$
begin
  delete from public.pairing_members where user_id = '00000000-0000-4000-8000-0000000078d4';
end $$;
insert into public.pod_invitations (id, pod_id, class_id, inviter_id, invitee_id, kind) values
  ('00000000-0000-4000-8000-000000078002', '00000000-0000-4000-8000-0000000078f1', '00000000-0000-4000-8000-00000078c1a5',
   '00000000-0000-4000-8000-0000000078a1', '00000000-0000-4000-8000-0000000078d4', 'invite'),
  ('00000000-0000-4000-8000-000000078003', '00000000-0000-4000-8000-0000000078f2', '00000000-0000-4000-8000-00000078c1a5',
   '00000000-0000-4000-8000-0000000078d4', '00000000-0000-4000-8000-0000000078d4', 'request');
set local role authenticated;
update public.pod_invitations set status = 'declined' where id = '00000000-0000-4000-8000-000000078002';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000078c3","role":"authenticated"}', true);
update public.pod_invitations set status = 'declined' where id = '00000000-0000-4000-8000-000000078003';
reset role;
do $$
begin
  if (select count(*) from public.pod_invitations where id in
      ('00000000-0000-4000-8000-000000078002', '00000000-0000-4000-8000-000000078003') and status = 'declined') <> 2 then
    raise exception 'FAIL: an invitation or a request can no longer be declined';
  end if;
end;
$$;

-- =============================================================================
-- 2. Days that exist
-- =============================================================================

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000078a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  bad date;
begin
  foreach bad in array array[date '20270-03-01', date '0027-03-01', date 'infinity', date '-infinity'] loop
    begin
      insert into public.project_tasks (project_id, title, metric, due)
      values ('00000000-0000-4000-8000-0000000078e1', 'bad day', 'status', bad);
      raise exception 'FAIL: a task is due on %', bad;
    exception when check_violation then null; end;
    begin
      update public.projects set deadline = bad where id = '00000000-0000-4000-8000-0000000078e1';
      raise exception 'FAIL: a project ends on %', bad;
    exception when check_violation then null; end;
  end loop;
  begin
    insert into public.projects (pairing_id, title, start_date, created_by)
    values ('00000000-0000-4000-8000-0000000078f1', 'never', date '20270-01-01', auth.uid());
    raise exception 'FAIL: a project starts in the year 20270';
  exception when check_violation then null; end;
  begin
    perform public.create_meeting_poll('00000000-0000-4000-8000-0000000078e1', 'X', 30, null,
                                       array[now() + interval '1 day', 'infinity'::timestamptz]);
    raise exception 'FAIL: a poll offers a time that never comes';
  exception when sqlstate 'SP013' then null; end;
  begin
    perform public.create_meeting_poll('00000000-0000-4000-8000-0000000078e1', 'X', 30, 'infinity',
                                       array[now() + interval '1 day', now() + interval '2 days']);
    raise exception 'FAIL: a poll closes never';
  exception when sqlstate 'SP013' then null; end;
end;
$$;

-- =============================================================================
-- 3. Another rhythm
-- =============================================================================

-- P began 5 days ago, every 4 days: the running round began yesterday (day 4).
select public.submit_checkin('00000000-0000-4000-8000-0000000078e1', 'mine');
do $$
declare
  t date := public.tokyo_today();
  p public.projects;
  r date;
begin
  select * into p from public.projects where id = '00000000-0000-4000-8000-0000000078e1';
  if p.checkin_from <> p.start_date then
    raise exception 'FAIL: a new project counts from another day than its first (%)', p.checkin_from;
  end if;

  -- Nobody writes the column themselves.
  update public.projects set checkin_from = t - 3 where id = p.id;
  select * into p from public.projects where id = p.id;
  if p.checkin_from <> p.start_date then
    raise exception 'FAIL: a member moved the round by hand';
  end if;

  -- Longer: the round goes on from the same day, and A has shared.
  update public.projects set checkin_every_days = 7 where id = p.id;
  select * into p from public.projects where id = p.id;
  if p.checkin_from <> t - 1 or p.start_date <> t - 5 then
    raise exception 'FAIL: after 4 to 7 days the round counts from % (project from %)', p.checkin_from, p.start_date;
  end if;
  begin
    perform public.submit_checkin(p.id, 'again');
    raise exception 'FAIL: who had shared could share again after the rhythm changed';
  exception when sqlstate 'SP008' then null; end;

  -- Shorter than the days gone by: the new round begins today, and A's
  -- check-in of the running round goes with it.
  update public.projects set checkin_every_days = 1 where id = p.id;
  select * into p from public.projects where id = p.id;
  select round_start into r from public.project_checkins where project_id = p.id and user_id = auth.uid();
  if p.checkin_from <> t or r <> t then
    raise exception 'FAIL: after 7 days to 1 the round is %, the check-in of %', p.checkin_from, r;
  end if;
  begin
    perform public.submit_checkin(p.id, 'again');
    raise exception 'FAIL: who had shared could share again after the round got shorter';
  exception when sqlstate 'SP008' then null; end;
  -- The note of the running round can still be corrected.
  perform public.update_checkin_note((select id from public.project_checkins where project_id = p.id and user_id = auth.uid()), 'better');
  -- Another change than the rhythm moves nothing.
  update public.projects set title = 'P2', checkin_every_days = 1 where id = p.id;
  if (select checkin_from from public.projects where id = p.id) <> t then
    raise exception 'FAIL: a new title moved the round';
  end if;
end;
$$;

-- B hasn't shared in the running round and can.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000078b2","role":"authenticated"}', true);
select public.submit_checkin('00000000-0000-4000-8000-0000000078e1', null);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000007801","role":"authenticated"}', true);
do $$
begin
  if (select s.checkins_this_round from public.class_team_summary('00000000-0000-4000-8000-00000078c1a5') s
      where s.project_title = 'P2') <> 2 then
    raise exception 'FAIL: the teacher''s count of this round is not 2';
  end if;
end;
$$;

-- The reminder comes on the last day of the round as it runs now.
reset role;
update public.projects set checkin_every_days = 1 where id = '00000000-0000-4000-8000-0000000078e2';
select private.queue_checkin_reminders();
do $$
begin
  if not exists (select 1 from public.push_events where kind = 'checkin_due' and user_id = '00000000-0000-4000-8000-0000000078c3') then
    raise exception 'FAIL: no reminder on the last day of the round';
  end if;
  if exists (select 1 from public.push_events where kind = 'checkin_due' and user_id = '00000000-0000-4000-8000-0000000078a1') then
    raise exception 'FAIL: a reminder to somebody who has shared';
  end if;
end;
$$;

-- =============================================================================
-- 4. Two people start the project
-- =============================================================================

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000078a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  two jsonb := '[{"title":"One","metric":"status","unit":null,"target_amount":null,"due":null,"position":1},
                 {"title":"Two","metric":"count","unit":"slides","target_amount":10,"due":"2027-03-01","position":2}]';
  new_id uuid;
begin
  -- The page A opened showed no project; there is one.
  begin
    perform public.start_project('00000000-0000-4000-8000-0000000078f1', 'Twice', null, 4, two, 0);
    raise exception 'FAIL: a second project was started by somebody who didn''t see the first';
  exception when sqlstate 'SP030' then null; end;

  -- Who saw it may start another one, with its tasks.
  new_id := public.start_project('00000000-0000-4000-8000-0000000078f1', 'Another', null, 3, two, 1);
  if (select count(*) from public.project_tasks where project_id = new_id) <> 2
     or (select created_by from public.projects where id = new_id) <> auth.uid() then
    raise exception 'FAIL: the new project lacks its tasks or its name';
  end if;

  -- All or nothing.
  begin
    perform public.start_project('00000000-0000-4000-8000-0000000078f1', 'Half', null, 4, '[{"title":"","metric":"status"}]', 2);
    raise exception 'FAIL: a project was saved with a task that can''t be';
  exception when check_violation then null; end;
  if exists (select 1 from public.projects where title = 'Half') then
    raise exception 'FAIL: half a project was saved';
  end if;

  -- First tasks only once.
  if public.add_first_tasks(new_id, two) then
    raise exception 'FAIL: a template''s tasks were added to tasks';
  end if;
  new_id := public.start_project('00000000-0000-4000-8000-0000000078f1', 'Empty', null, 4, null, 2);
  if not public.add_first_tasks(new_id, two) or public.add_first_tasks(new_id, two) then
    raise exception 'FAIL: the first tasks went in never or twice';
  end if;
  if (select count(*) from public.project_tasks where project_id = new_id) <> 2 then
    raise exception 'FAIL: the first tasks are not two';
  end if;

  -- Another team's: the policies hold as for a plain insert.
  begin
    perform public.start_project('00000000-0000-4000-8000-0000000078f2', 'Not mine', null, 4, null, 0);
    raise exception 'FAIL: A started a project in another team';
  exception when insufficient_privilege then null; end;
  begin
    perform public.add_first_tasks('00000000-0000-4000-8000-0000000078e2', two);
    raise exception 'FAIL: A added tasks to another team''s project';
  exception when insufficient_privilege then null; end;
end;
$$;

-- =============================================================================
-- 5. Sent twice, saved once
-- =============================================================================

do $$
declare
  times timestamptz[] := array[now() + interval '1 day', now() + interval '2 days'];
  one uuid;
begin
  one := public.create_meeting_poll('00000000-0000-4000-8000-0000000078e1', 'When', 30, null, times, '00000000-0000-4000-8000-000000078011');
  if one <> '00000000-0000-4000-8000-000000078011'
     or public.create_meeting_poll('00000000-0000-4000-8000-0000000078e1', 'When', 30, null, times, one) <> one
     or (select count(*) from public.meeting_poll_options where poll_id = one) <> 2 then
    raise exception 'FAIL: a poll sent twice is not one poll';
  end if;
  -- Without an id, as the app before 0078 calls it.
  if public.create_meeting_poll('00000000-0000-4000-8000-0000000078e1', 'When', 30, null, times) = one then
    raise exception 'FAIL: a poll without an id took another''s';
  end if;
end;
$$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000007801","role":"authenticated"}', true);
do $$
declare
  k uuid := '00000000-0000-4000-8000-00000078c1a5';
begin
  perform public.post_class_announcement(k, 'Hello', '00000000-0000-4000-8000-000000078021');
  perform public.post_class_announcement(k, 'Hello', '00000000-0000-4000-8000-000000078021');
  perform public.post_class_announcement(k, 'Hello');
  if (select count(*) from public.class_announcements where class_id = k) <> 2 then
    raise exception 'FAIL: an announcement sent twice is there twice';
  end if;
  perform public.add_class_project(k, 'For all', null, 4, '[]', '00000000-0000-4000-8000-000000078031');
  perform public.add_class_project(k, 'For all', null, 4, '[]', '00000000-0000-4000-8000-000000078031');
  if (select count(*) from public.class_projects where class_id = k) <> 1 then
    raise exception 'FAIL: a class project sent twice is there twice';
  end if;
  begin
    perform public.add_class_project(k, 'Bad day', date '20270-03-01', 4, '[]');
    raise exception 'FAIL: a class project ends in the year 20270';
  exception when check_violation then null; end;
  begin
    perform public.add_class_milestone(k, 'Bad day', date '20270-03-01', 50);
    raise exception 'FAIL: a milestone in the year 20270';
  exception when check_violation then null; end;
end;
$$;
reset role;
do $$
begin
  if (select count(*) from public.push_events where kind = 'announcement' and user_id = '00000000-0000-4000-8000-0000000078a1') <> 2 then
    raise exception 'FAIL: an announcement sent twice told a student twice';
  end if;
  if (select count(*) from public.projects where title = 'For all' and pairing_id = '00000000-0000-4000-8000-0000000078f1') <> 1 then
    raise exception 'FAIL: a team got a class project twice, or not at all';
  end if;
end;
$$;

-- =============================================================================
-- 6. The calendar of a closed class
-- =============================================================================

update public.project_tasks set owner_id = '00000000-0000-4000-8000-0000000078a1', due = public.tokyo_today() + 2
where title = 'Two' and project_id = (select id from public.projects where title = 'Another');
update public.meeting_polls set status = 'confirmed',
  chosen_option_id = (select id from public.meeting_poll_options where poll_id = '00000000-0000-4000-8000-000000078011' order by starts_at limit 1)
where id = '00000000-0000-4000-8000-000000078011';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000078a1","role":"authenticated"}', true);
do $$
declare
  feed text := public.new_calendar_feed('en');
  seen jsonb;
  kinds text;
begin
  seen := public.calendar_feed_events(feed) -> 'events';
  select string_agg(distinct e->>'kind', ',' order by e->>'kind') into kinds from jsonb_array_elements(seen) e;
  if kinds <> 'checkin,due,meeting' then
    raise exception 'FAIL: the calendar of an open class has % only', kinds;
  end if;
  if exists (select 1 from jsonb_array_elements(seen) e where (e->>'project_id') is null)
     or not exists (select 1 from jsonb_array_elements(seen) e
                    where e->>'kind' = 'meeting' and e->>'project_id' = '00000000-0000-4000-8000-0000000078e1') then
    raise exception 'FAIL: an entry doesn''t say which project it is of';
  end if;

  update public.classes set closed_at = now() where id = '00000000-0000-4000-8000-00000078c1a5';
  seen := public.calendar_feed_events(feed) -> 'events';
  select string_agg(distinct e->>'kind', ',' order by e->>'kind') into kinds from jsonb_array_elements(seen) e;
  if kinds is distinct from 'meeting' then
    raise exception 'FAIL: the calendar of a closed class still has %', kinds;
  end if;
end;
$$;

select 'all RLS tests passed' as result;

rollback;
