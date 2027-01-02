-- =============================================================================
-- rls_team_news.sql — tests for 0077 (what a team hears about, one reminder a
-- morning, the team limit, accounts nobody uses)
-- =============================================================================
-- ONE transaction that ends in ROLLBACK, like the other files here.
-- Success is the final row: result = 'all RLS tests passed'.
--
-- Cast (all @andrew.ac.jp):
--   A, B, C — class K (teams of at most 3), team F1
--   D       — class K, team F2 (a classmate in another team)
--   E, G    — class K, in no team
--   O       — organizer of K
--   X       — organizer of class L, which is open and has a student (Y)
-- =============================================================================

begin;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000077a1', 'rls-test-tna@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000077b2', 'rls-test-tnb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000077c3', 'rls-test-tnc@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000077d4', 'rls-test-tnd@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000077e5', 'rls-test-tne@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000077f6', 'rls-test-tng@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000007701', 'rls-test-tno@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000007702', 'rls-test-tnx@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000007703', 'rls-test-tny@andrew.ac.jp', 'authenticated', 'authenticated');

insert into public.classes (id, name, university, term, created_by, team_size_limit) values
  ('00000000-0000-4000-8000-00000077c1a5', 'RLS test class K', 'Test', 'test', '00000000-0000-4000-8000-000000007701', 3),
  ('00000000-0000-4000-8000-00000077c1a6', 'RLS test class L', 'Test', 'test', '00000000-0000-4000-8000-000000007702', 3);

insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000077a1', '00000000-0000-4000-8000-00000077c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000077b2', '00000000-0000-4000-8000-00000077c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000077c3', '00000000-0000-4000-8000-00000077c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000077d4', '00000000-0000-4000-8000-00000077c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000077e5', '00000000-0000-4000-8000-00000077c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000077f6', '00000000-0000-4000-8000-00000077c1a5', 'student'),
  ('00000000-0000-4000-8000-000000007701', '00000000-0000-4000-8000-00000077c1a5', 'organizer'),
  ('00000000-0000-4000-8000-000000007702', '00000000-0000-4000-8000-00000077c1a6', 'organizer'),
  ('00000000-0000-4000-8000-000000007703', '00000000-0000-4000-8000-00000077c1a6', 'student');

insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000077f1', '00000000-0000-4000-8000-00000077c1a5'),
  ('00000000-0000-4000-8000-0000000077f2', '00000000-0000-4000-8000-00000077c1a5');

insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000077f1', '00000000-0000-4000-8000-0000000077a1'),
  ('00000000-0000-4000-8000-0000000077f1', '00000000-0000-4000-8000-0000000077b2'),
  ('00000000-0000-4000-8000-0000000077f2', '00000000-0000-4000-8000-0000000077d4');

-- =============================================================================
-- 1 and 2. The team's size; taking back an invitation or a request
-- =============================================================================

-- E and G ask to join; A also invites C, and takes one invitation back.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077e5","role":"authenticated"}', true);
set local role authenticated;
insert into public.pod_invitations (id, pod_id, class_id, inviter_id, invitee_id, kind) values
  ('00000000-0000-4000-8000-000000770e01', '00000000-0000-4000-8000-0000000077f1', '00000000-0000-4000-8000-00000077c1a5',
   '00000000-0000-4000-8000-0000000077e5', '00000000-0000-4000-8000-0000000077e5', 'request'),
  ('00000000-0000-4000-8000-000000770e02', '00000000-0000-4000-8000-0000000077f2', '00000000-0000-4000-8000-00000077c1a5',
   '00000000-0000-4000-8000-0000000077e5', '00000000-0000-4000-8000-0000000077e5', 'request');
do $$
declare
  n integer;
begin
  with gone as (delete from public.pod_invitations where id = '00000000-0000-4000-8000-000000770e02' returning 1)
  select count(*) into n from gone;
  if n <> 1 then raise exception 'FAIL: E couldn''t take back the request they sent'; end if;
end $$;
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077f6","role":"authenticated"}', true);
set local role authenticated;
insert into public.pod_invitations (id, pod_id, class_id, inviter_id, invitee_id, kind) values
  ('00000000-0000-4000-8000-000000770f01', '00000000-0000-4000-8000-0000000077f1', '00000000-0000-4000-8000-00000077c1a5',
   '00000000-0000-4000-8000-0000000077f6', '00000000-0000-4000-8000-0000000077f6', 'request');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077a1","role":"authenticated"}', true);
set local role authenticated;
insert into public.pod_invitations (id, pod_id, class_id, inviter_id, invitee_id, kind) values
  ('00000000-0000-4000-8000-000000770a01', '00000000-0000-4000-8000-0000000077f1', '00000000-0000-4000-8000-00000077c1a5',
   '00000000-0000-4000-8000-0000000077a1', '00000000-0000-4000-8000-0000000077c3', 'invite');
do $$
declare
  n integer;
begin
  -- E's request to the team is E's to take back, not A's (A says no to it).
  with gone as (delete from public.pod_invitations where id = '00000000-0000-4000-8000-000000770e01' returning 1)
  select count(*) into n from gone;
  if n <> 0 then raise exception 'FAIL: A deleted somebody else''s request'; end if;
end $$;
reset role;

-- B (the same team) can't take back A's invitation; A can.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077b2","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  n integer;
begin
  with gone as (delete from public.pod_invitations where id = '00000000-0000-4000-8000-000000770a01' returning 1)
  select count(*) into n from gone;
  if n <> 0 then raise exception 'FAIL: B took back A''s invitation'; end if;

  -- The third seat goes to E; G is the fourth.
  perform public.accept_pod_invitation('00000000-0000-4000-8000-000000770e01');
  begin
    perform public.accept_pod_invitation('00000000-0000-4000-8000-000000770f01');
    raise exception 'FAIL: a fourth person got into a team of at most 3';
  exception when sqlstate 'SP014' then null;
  end;
end $$;
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077c3","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.accept_pod_invitation('00000000-0000-4000-8000-000000770a01');
  raise exception 'FAIL: an invitation led into a full team';
exception when sqlstate 'SP014' then null;
end $$;
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  n integer;
begin
  with gone as (delete from public.pod_invitations where id = '00000000-0000-4000-8000-000000770a01' returning 1)
  select count(*) into n from gone;
  if n <> 1 then raise exception 'FAIL: A couldn''t take back their own invitation'; end if;
end $$;
reset role;

do $$
begin
  if (select count(*) from public.pairing_members where pairing_id = '00000000-0000-4000-8000-0000000077f1') <> 3 then
    raise exception 'FAIL: the team doesn''t have 3 members';
  end if;
  if (select status from public.pod_invitations where id = '00000000-0000-4000-8000-000000770f01') <> 'pending' then
    raise exception 'FAIL: a refused request was marked as accepted';
  end if;
end $$;

-- =============================================================================
-- 3 and 4. Given to you; 「困っています」
-- =============================================================================

-- Two projects of F1, both with a check-in day today.
alter table public.projects disable trigger user;
insert into public.projects (id, pairing_id, title, created_by, start_date, checkin_from, checkin_every_days, created_at) values
  ('00000000-0000-4000-8000-000000770001', '00000000-0000-4000-8000-0000000077f1', 'First',
   '00000000-0000-4000-8000-0000000077a1', (now() at time zone 'Asia/Tokyo')::date - 11, (now() at time zone 'Asia/Tokyo')::date - 11, 4, now() - interval '11 days'),
  ('00000000-0000-4000-8000-000000770002', '00000000-0000-4000-8000-0000000077f1', 'Second',
   '00000000-0000-4000-8000-0000000077a1', (now() at time zone 'Asia/Tokyo')::date - 11, (now() at time zone 'Asia/Tokyo')::date - 11, 4, now() - interval '11 days');
alter table public.projects enable trigger user;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077a1","role":"authenticated"}', true);
set local role authenticated;
insert into public.project_tasks (id, project_id, title, owner_id, metric, unit, target_amount, given_by, given_at) values
  ('00000000-0000-4000-8000-000000770101', '00000000-0000-4000-8000-000000770001', 'Mine',
   '00000000-0000-4000-8000-0000000077a1', 'count', 'p', 10, '00000000-0000-4000-8000-0000000077b2', now()),
  ('00000000-0000-4000-8000-000000770102', '00000000-0000-4000-8000-000000770001', 'For B',
   '00000000-0000-4000-8000-0000000077b2', 'count', 'p', 10, null, null),
  ('00000000-0000-4000-8000-000000770103', '00000000-0000-4000-8000-000000770001', 'Nobody''s', null, 'count', 'p', 10, null, null);
-- Handed over, and somebody else's name on it.
update public.project_tasks set owner_id = '00000000-0000-4000-8000-0000000077b2', given_by = '00000000-0000-4000-8000-0000000077e5'
where id = '00000000-0000-4000-8000-000000770101';
update public.project_tasks set given_by = '00000000-0000-4000-8000-0000000077e5', given_at = now() - interval '9 days'
where id = '00000000-0000-4000-8000-000000770102';
reset role;

do $$
declare
  a constant uuid := '00000000-0000-4000-8000-0000000077a1';
  b constant uuid := '00000000-0000-4000-8000-0000000077b2';
begin
  if (select count(*) from public.project_tasks where project_id = '00000000-0000-4000-8000-000000770001'
        and owner_id = b and given_by = a and given_at = now()) <> 2 then
    raise exception 'FAIL: the two tasks don''t say that A gave them to B';
  end if;
  if (select string_agg(right(task_id::text, 3), ',' order by task_id) from public.push_events where kind = 'task_given' and user_id = b) is distinct from '101,102' then
    raise exception 'FAIL: B was not told about the two tasks A gave them';
  end if;
  if exists (select 1 from public.push_events where kind = 'task_given' and user_id <> b and task_id::text like '00000000-0000-4000-8000-00000077%') then
    raise exception 'FAIL: somebody else was told';
  end if;
end $$;

-- A takes one back; B takes the free one, and is stuck on the other.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077a1","role":"authenticated"}', true);
set local role authenticated;
update public.project_tasks set owner_id = '00000000-0000-4000-8000-0000000077a1' where id = '00000000-0000-4000-8000-000000770101';
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077b2","role":"authenticated"}', true);
set local role authenticated;
update public.project_tasks set owner_id = '00000000-0000-4000-8000-0000000077b2' where id = '00000000-0000-4000-8000-000000770103';
update public.project_tasks set stuck_note = 'RLS test secret' where id = '00000000-0000-4000-8000-000000770102';
update public.project_tasks set stuck_note = null where id = '00000000-0000-4000-8000-000000770102';
update public.project_tasks set stuck_note = 'again' where id = '00000000-0000-4000-8000-000000770102';
reset role;

do $$
begin
  if exists (select 1 from public.project_tasks where id in ('00000000-0000-4000-8000-000000770101', '00000000-0000-4000-8000-000000770103')
             and (given_by is not null or given_at is not null)) then
    raise exception 'FAIL: a task somebody took themselves says it was given';
  end if;
  if (select count(*) from public.push_events where kind = 'task_given' and task_id = '00000000-0000-4000-8000-000000770103') <> 0 then
    raise exception 'FAIL: a push about a task B took themselves';
  end if;
  if (select string_agg(right(user_id::text, 2), ',' order by user_id) from public.push_events
      where kind = 'task_stuck' and task_id = '00000000-0000-4000-8000-000000770102') is distinct from 'a1,e5' then
    raise exception 'FAIL: 「困っています」 told %, expected A and E, once', (select string_agg(right(user_id::text, 2), ',' order by user_id) from public.push_events where kind = 'task_stuck');
  end if;
  if exists (select 1 from public.push_events where ref_key like '%secret%') then
    raise exception 'FAIL: the note is in the queue';
  end if;
end $$;

-- =============================================================================
-- 5. Another time for a fixed meeting
-- =============================================================================

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  poll uuid;
begin
  poll := public.create_meeting_poll('00000000-0000-4000-8000-000000770001', 'Moves', 30, null,
    array[now() + interval '2 days', now() + interval '3 days']);
  perform set_config('test.poll', poll::text, true);
  begin
    perform public.change_meeting_time(poll, now() + interval '4 days');
    raise exception 'FAIL: a poll that is still open got a time';
  exception when sqlstate 'SP012' then null;
  end;
  perform public.confirm_meeting_poll(poll, (select id from public.meeting_poll_options where poll_id = poll order by starts_at limit 1));
  begin
    perform public.change_meeting_time(poll, now() - interval '1 hour');
    raise exception 'FAIL: a meeting moved into the past';
  exception when sqlstate 'SP013' then null;
  end;
end $$;
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077d4","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.change_meeting_time(current_setting('test.poll')::uuid, now() + interval '4 days');
  raise exception 'FAIL: another team moved the meeting';
exception when insufficient_privilege then null;
end $$;
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077b2","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  poll constant uuid := current_setting('test.poll')::uuid;
begin
  perform public.change_meeting_time(poll, now() + interval '4 days');  -- a new time
  perform public.change_meeting_time(poll, now() + interval '4 days');  -- the same one: nothing
  if (select count(*) from public.meeting_poll_options where poll_id = poll) <> 3 then
    raise exception 'FAIL: expected the two times and the new one';
  end if;
  perform public.change_meeting_time(poll, now() + interval '2 days');  -- back to the first
  if (select o.starts_at from public.meeting_polls p join public.meeting_poll_options o on o.id = p.chosen_option_id where p.id = poll)
     <> now() + interval '2 days' then
    raise exception 'FAIL: the meeting is not at the time it was moved to';
  end if;
  for i in 1..8 loop
    perform public.change_meeting_time(poll, now() + interval '5 days' + i * interval '1 hour');
  end loop;
  begin
    perform public.change_meeting_time(poll, now() + interval '9 days');
    raise exception 'FAIL: an eleventh change on one day';
  exception when sqlstate 'SP025' then null;
  end;
end $$;
reset role;

do $$
declare
  poll constant uuid := current_setting('test.poll')::uuid;
begin
  if (select string_agg(distinct right(user_id::text, 2), ',') from public.push_events where kind = 'meeting_moved' and poll_id = poll) <> 'a1,e5' then
    raise exception 'FAIL: the wrong people heard that the meeting moved';
  end if;
  if (select count(*) from public.push_events where kind = 'meeting_moved' and poll_id = poll and user_id::text like '%a1') <> 10 then
    raise exception 'FAIL: a change was not told (back to an earlier time is news too)';
  end if;
  if exists (select 1 from public.push_events where kind = 'meeting_moved' and poll_id = poll
             and not (split_part(ref_key, '@', 2)::timestamptz > now())) then
    raise exception 'FAIL: the push doesn''t carry the new time';
  end if;
end $$;

-- =============================================================================
-- 6. One reminder a morning
-- =============================================================================

-- As the database itself: B has two tasks without news for 4 days, one of them
-- waits for a task of A's that isn't done, the other for one of B's own.
select set_config('request.jwt.claims', '', true);
update public.project_tasks set created_at = now() - interval '4 days' where project_id = '00000000-0000-4000-8000-000000770001';
insert into public.task_dependencies (task_id, depends_on) values
  ('00000000-0000-4000-8000-000000770102', '00000000-0000-4000-8000-000000770101'),
  ('00000000-0000-4000-8000-000000770103', '00000000-0000-4000-8000-000000770102');
do $$
declare
  b constant uuid := '00000000-0000-4000-8000-0000000077b2';
begin
  perform private.queue_morning_reminders();
  if (select string_agg(right(task_id::text, 3), ',' order by task_id) from public.push_events where kind = 'task_stalled' and user_id = b) is distinct from '103' then
    raise exception 'FAIL: stalled for B: %, expected only 103', (select string_agg(right(task_id::text, 3), ',' order by task_id) from public.push_events where kind = 'task_stalled' and user_id = b);
  end if;
  if (select count(*) from public.push_events where kind = 'checkin_due' and user_id = b) <> 2 then
    raise exception 'FAIL: no check-in reminder for each of B''s projects';
  end if;
  if (select count(*) from public.push_events where kind = 'weekly_digest' and user_id = b)
     <> (case when extract(isodow from now() at time zone 'Asia/Tokyo') = 1 then 2 else 0 end) then
    raise exception 'FAIL: the weekly reminder is for Mondays';
  end if;

  update public.project_tasks set status = 'done' where id = '00000000-0000-4000-8000-000000770101';
  perform private.queue_morning_reminders();
  if (select count(*) from public.push_events where kind = 'task_stalled' and user_id = b) <> 2 then
    raise exception 'FAIL: what B waited for is done, and B isn''t reminded';
  end if;
end $$;

do $$
begin
  if exists (select 1 from cron.job where jobname in ('queue-stalled-task-pushes', 'queue-checkin-reminders', 'queue-weekly-digests', 'queue-task-due-pushes')) then
    raise exception 'FAIL: one of the four old morning jobs still runs';
  end if;
  if (select count(*) from cron.job where (jobname, schedule) in (('queue-morning-reminders', '0 0 * * *'), ('delete-idle-accounts', '40 18 * * *'))) <> 2 then
    raise exception 'FAIL: the morning job or the one for idle accounts is missing';
  end if;
end $$;

-- =============================================================================
-- 7. Milestones count teams
-- =============================================================================

insert into public.class_milestones (class_id, title, due, target_percent) values
  ('00000000-0000-4000-8000-00000077c1a5', 'Draft', (now() at time zone 'Asia/Tokyo')::date + 7, 30);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000007701","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  m record;
begin
  -- F1 has two projects: one of its three tasks is done (33%), and an empty one.
  select * into m from public.class_milestone_status('00000000-0000-4000-8000-00000077c1a5');
  if m.teams <> 1 or m.reached <> 1 then
    raise exception 'FAIL: % of % teams reached it, expected 1 of 1', m.reached, m.teams;
  end if;
end $$;
reset role;

-- =============================================================================
-- 8. Accounts nobody uses
-- =============================================================================

-- Everybody here signed up two years ago. B opened the app last month, C logged
-- in last month, X teaches an open class with a student; A, D, E, G, O and Y
-- have been away for more than a year.
update auth.users set created_at = now() - interval '2 years', last_sign_in_at = now() - interval '2 years' where email like 'rls-test-tn_@andrew.ac.jp';
update auth.users set last_sign_in_at = now() - interval '1 month' where email in ('rls-test-tnc@andrew.ac.jp', 'rls-test-tny@andrew.ac.jp');
insert into public.member_presence (user_id, last_seen_at) values
  ('00000000-0000-4000-8000-0000000077b2', now() - interval '1 month'),
  ('00000000-0000-4000-8000-0000000077a1', now() - interval '366 days')
on conflict (user_id) do update set last_seen_at = excluded.last_seen_at;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077b2","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    perform private.delete_account('00000000-0000-4000-8000-0000000077a1');
    raise exception 'FAIL: a student deleted somebody''s account';
  exception when insufficient_privilege then null;
  end;
  begin
    perform private.delete_idle_accounts();
    raise exception 'FAIL: a student ran the job for idle accounts';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

select set_config('request.jwt.claims', '', true);
do $$
declare
  left_over text;
begin
  perform private.delete_idle_accounts();
  select string_agg(substr(email, 12, 1), ',' order by email) into left_over from auth.users where email like 'rls-test-tn_@andrew.ac.jp';
  -- O's class is open and has students, so O stays too until they are gone.
  if left_over <> 'b,c,o,x,y' then
    raise exception 'FAIL: left after a year: %, expected b,c,o,x,y', left_over;
  end if;
  -- B's team goes on; D's, where nobody is left, is gone. What A gave is nobody's news.
  if not exists (select 1 from public.pairings where id = '00000000-0000-4000-8000-0000000077f1')
     or exists (select 1 from public.pairings where id = '00000000-0000-4000-8000-0000000077f2') then
    raise exception 'FAIL: the wrong team went with the accounts';
  end if;
  if not exists (select 1 from public.project_tasks where id = '00000000-0000-4000-8000-000000770102' and given_by is null
                 and owner_id = '00000000-0000-4000-8000-0000000077b2') then
    raise exception 'FAIL: B''s task didn''t survive the account of the person who gave it';
  end if;
end $$;

select 'all RLS tests passed' as result;
rollback;
