-- =============================================================================
-- rls_meeting_news.sql — tests for 0076 (a meeting that is fixed or called off
-- is told, and reminders go only to people they are for)
-- =============================================================================
-- ONE transaction that ends in ROLLBACK, like the other files here.
-- Success is the final row: result = 'all RLS tests passed'.
-- The queue functions look at every team, so each check counts only the people
-- made here: the file also runs where real reminders are due (the dry run).
--
-- Cast (all @andrew.ac.jp):
--   A, B, C — class K, team F1
--   D       — class K, team F2 (a classmate in another team)
--   O       — organizer of K
-- =============================================================================

begin;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000076a1', 'rls-test-mna@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000076b2', 'rls-test-mnb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000076c3', 'rls-test-mnc@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000076d4', 'rls-test-mnd@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000076e5', 'rls-test-mno@andrew.ac.jp', 'authenticated', 'authenticated');

insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000076c1a5', 'RLS test class K', 'Test', 'test',
   '00000000-0000-4000-8000-0000000076e5');

insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000076a1', '00000000-0000-4000-8000-00000076c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000076b2', '00000000-0000-4000-8000-00000076c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000076c3', '00000000-0000-4000-8000-00000076c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000076d4', '00000000-0000-4000-8000-00000076c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000076e5', '00000000-0000-4000-8000-00000076c1a5', 'organizer');

insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000076f1', '00000000-0000-4000-8000-00000076c1a5'),
  ('00000000-0000-4000-8000-0000000076f2', '00000000-0000-4000-8000-00000076c1a5');

insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000076f1', '00000000-0000-4000-8000-0000000076a1'),
  ('00000000-0000-4000-8000-0000000076f1', '00000000-0000-4000-8000-0000000076b2'),
  ('00000000-0000-4000-8000-0000000076f1', '00000000-0000-4000-8000-0000000076c3'),
  ('00000000-0000-4000-8000-0000000076f2', '00000000-0000-4000-8000-0000000076d4');

-- Both started 11 days ago with a check-in every 4 days, so today is the last
-- day of a round. The second one is finished further down.
insert into public.projects (id, pairing_id, title, created_by, start_date, checkin_every_days, created_at) values
  ('00000000-0000-4000-8000-000000760001', '00000000-0000-4000-8000-0000000076f1', 'Going on',
   '00000000-0000-4000-8000-0000000076a1', (now() at time zone 'Asia/Tokyo')::date - 11, 4, now() - interval '11 days'),
  ('00000000-0000-4000-8000-000000760002', '00000000-0000-4000-8000-0000000076f1', 'Gets finished',
   '00000000-0000-4000-8000-0000000076a1', (now() at time zone 'Asia/Tokyo')::date - 11, 4, now() - interval '11 days');

insert into public.project_tasks (id, project_id, title, owner_id, metric, unit, target_amount, status, due, created_at) values
  ('00000000-0000-4000-8000-000000760101', '00000000-0000-4000-8000-000000760001', 'Slides',
   '00000000-0000-4000-8000-0000000076a1', 'count', 'p', 10, 'doing', null, now() - interval '10 days'),
  ('00000000-0000-4000-8000-000000760102', '00000000-0000-4000-8000-000000760001', 'Data',
   '00000000-0000-4000-8000-0000000076b2', 'count', 'rows', 10, 'doing',
   (now() at time zone 'Asia/Tokyo')::date + 1, now() - interval '10 days'),
  ('00000000-0000-4000-8000-000000760103', '00000000-0000-4000-8000-000000760002', 'Old slides',
   '00000000-0000-4000-8000-0000000076a1', 'count', 'p', 10, 'doing', null, now() - interval '10 days');

-- Who was queued one kind of push for one poll: 'a1,b2'.
create function pg_temp.told(p_kind text, p_poll uuid) returns text language sql as $$
  select coalesce(string_agg(right(user_id::text, 2), ',' order by user_id), '')
  from public.push_events where kind = p_kind and poll_id = p_poll;
$$;

-- =============================================================================
-- A makes the polls, B fixes them, C calls one off
-- =============================================================================

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000076a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  p constant uuid := '00000000-0000-4000-8000-000000760001';
begin
  perform set_config('test.fixed', public.create_meeting_poll(p, 'Fixed', 30, null,
    array[now() + interval '2 days', now() + interval '3 days'])::text, true);
  perform set_config('test.open', public.create_meeting_poll(p, 'Never fixed', 30, null,
    array[now() + interval '2 days', now() + interval '3 days'])::text, true);
  perform set_config('test.past', public.create_meeting_poll(p, 'Was yesterday', 30, null,
    array[now() + interval '2 days', now() + interval '3 days'])::text, true);
  perform set_config('test.soon', public.create_meeting_poll(p, 'Soon', 30, null,
    array[now() + interval '5 hours', now() + interval '3 days'])::text, true);
  perform set_config('test.finished', public.create_meeting_poll('00000000-0000-4000-8000-000000760002', 'In the other one', 30, null,
    array[now() + interval '5 hours', now() + interval '3 days'])::text, true);

  -- Who decided is written by the two functions only.
  begin
    update public.meeting_polls set decided_by = '00000000-0000-4000-8000-0000000076b2' where id = current_setting('test.fixed')::uuid;
    raise exception 'FAIL: a student wrote who decided';
  exception when insufficient_privilege then null;
  end;
  begin
    perform private.queue_meeting_news();
    raise exception 'FAIL: a student ran queue_meeting_news';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000076b2","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  name text;
  poll uuid;
begin
  foreach name in array array['fixed', 'past', 'soon', 'finished'] loop
    poll := current_setting('test.' || name)::uuid;
    perform public.confirm_meeting_poll(poll,
      (select o.id from public.meeting_poll_options o where o.poll_id = poll order by o.starts_at limit 1));
  end loop;
end $$;
reset role;

do $$
declare
  a     constant uuid := '00000000-0000-4000-8000-0000000076a1';
  b     constant uuid := '00000000-0000-4000-8000-0000000076b2';
  fixed constant uuid := current_setting('test.fixed')::uuid;
  starts timestamptz;
begin
  if pg_temp.told('meeting_fixed', fixed) <> 'a1,c3' then
    raise exception 'FAIL: told that a time was fixed: %, expected a1,c3 (the team, not B who did it)', pg_temp.told('meeting_fixed', fixed);
  end if;
  if not exists (select 1 from public.meeting_polls where id = fixed and decided_by = b and decided_at = now()) then
    raise exception 'FAIL: the poll doesn''t say who fixed it and when';
  end if;
  select o.starts_at into starts from public.meeting_poll_options o join public.meeting_polls p on p.chosen_option_id = o.id where p.id = fixed;
  if exists (
    select 1 from public.push_events where kind = 'meeting_fixed' and poll_id = fixed
      and (split_part(ref_key, '@', 1) <> fixed::text
           or abs(extract(epoch from split_part(ref_key, '@', 2)::timestamptz - starts)) > 1)
  ) then
    raise exception 'FAIL: the push doesn''t carry the time of the meeting';
  end if;
  if exists (select 1 from public.push_events where kind in ('meeting_fixed', 'meeting_cancelled')
             and user_id in ('00000000-0000-4000-8000-0000000076d4', '00000000-0000-4000-8000-0000000076e5')) then
    raise exception 'FAIL: another team or the teacher was told about a meeting';
  end if;

  -- One meeting is over by now.
  update public.meeting_poll_options set starts_at = starts_at - interval '3 days'
  where id = (select chosen_option_id from public.meeting_polls where id = current_setting('test.past')::uuid);
end $$;

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000076c3","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.cancel_meeting_poll(current_setting('test.fixed')::uuid);
  perform public.cancel_meeting_poll(current_setting('test.open')::uuid);
  perform public.cancel_meeting_poll(current_setting('test.past')::uuid);
end $$;
reset role;

do $$
declare
  c     constant uuid := '00000000-0000-4000-8000-0000000076c3';
  fixed constant uuid := current_setting('test.fixed')::uuid;
begin
  if pg_temp.told('meeting_cancelled', fixed) <> 'a1,b2' then
    raise exception 'FAIL: told that the meeting is off: %, expected a1,b2', pg_temp.told('meeting_cancelled', fixed);
  end if;
  if exists (select 1 from public.push_events where kind = 'meeting_cancelled' and poll_id = fixed
             and split_part(ref_key, '@', 2)::timestamptz < now() + interval '47 hours') then
    raise exception 'FAIL: the push about a meeting that is off must still carry its time';
  end if;
  if not exists (select 1 from public.meeting_polls where id = fixed and decided_by = c and status = 'cancelled') then
    raise exception 'FAIL: the poll doesn''t say who called it off';
  end if;
  if pg_temp.told('meeting_cancelled', current_setting('test.open')::uuid) <> '' then
    raise exception 'FAIL: a poll without a time was pushed when it was called off';
  end if;
  if pg_temp.told('meeting_cancelled', current_setting('test.past')::uuid) <> '' then
    raise exception 'FAIL: a meeting that was over was pushed when it was called off';
  end if;

  -- The check constraint: news about a meeting needs its poll.
  begin
    insert into public.push_events (user_id, kind, ref_key) values (c, 'meeting_fixed', 'no-poll');
    raise exception 'FAIL: news without its meeting was saved';
  exception when check_violation then null;
  end;
end $$;

-- =============================================================================
-- Reminders: a finished project, お休み, a deadline that has passed
-- =============================================================================

update public.projects set status = 'done', finished_at = now() where id = '00000000-0000-4000-8000-000000760002';
-- B is away until today; A was until yesterday.
insert into public.member_presence (user_id, away_until) values
  ('00000000-0000-4000-8000-0000000076b2', (now() at time zone 'Asia/Tokyo')::date),
  ('00000000-0000-4000-8000-0000000076a1', (now() at time zone 'Asia/Tokyo')::date - 1)
on conflict (user_id) do update set away_until = excluded.away_until;

do $$
declare
  o        constant uuid := '00000000-0000-4000-8000-0000000076e5';
  going_on constant uuid := '00000000-0000-4000-8000-000000760001';
  got text;
begin
  -- Fixed a moment ago: everyone was just told, so the reminder waits.
  perform private.queue_meeting_reminders();
  if exists (select 1 from public.push_events where kind = 'meeting_reminder' and user_id::text like '00000000-0000-4000-8000-0000000076%') then
    raise exception 'FAIL: a reminder right after the time was fixed';
  end if;
  update public.meeting_polls set decided_at = now() - interval '7 hours'
  where status = 'confirmed' and project_id in (going_on, '00000000-0000-4000-8000-000000760002');
  perform private.queue_meeting_reminders();
  if pg_temp.told('meeting_reminder', current_setting('test.soon')::uuid) <> 'a1,b2,c3' then
    raise exception 'FAIL: reminded of the meeting: %, expected all three (also B, who is away)', pg_temp.told('meeting_reminder', current_setting('test.soon')::uuid);
  end if;
  if pg_temp.told('meeting_reminder', current_setting('test.finished')::uuid) <> '' then
    raise exception 'FAIL: reminded of a meeting in a finished project';
  end if;

  perform private.queue_stalled_tasks();
  select string_agg(right(user_id::text, 2) || ':' || right(task_id::text, 3), ',' order by user_id, task_id) into got
  from public.push_events where kind = 'task_stalled' and user_id::text like '00000000-0000-4000-8000-0000000076%';
  if got is distinct from 'a1:101' then
    raise exception 'FAIL: told that a task hasn''t moved: %, expected only A about Slides (not the finished project, not B who is away)', got;
  end if;

  perform private.queue_checkin_reminders();
  perform private.queue_weekly_digests();
  select string_agg(kind || ':' || right(user_id::text, 2), ',' order by kind, user_id) into got
  from public.push_events where kind in ('checkin_due', 'weekly_digest') and user_id::text like '00000000-0000-4000-8000-0000000076%';
  if got is distinct from 'checkin_due:a1,checkin_due:c3,weekly_digest:a1,weekly_digest:c3' then
    raise exception 'FAIL: check-in day and the weekly word: %, expected A and C but not B who is away', got;
  end if;

  -- A due date stays a due date.
  perform private.queue_task_due_pushes();
  if not exists (select 1 from public.push_events where kind = 'task_due_soon' and task_id = '00000000-0000-4000-8000-000000760102') then
    raise exception 'FAIL: B must hear about tomorrow''s due date, away or not';
  end if;

  -- The teacher: a project past its deadline asks nothing any more.
  update public.projects set deadline = (now() at time zone 'Asia/Tokyo')::date - 1 where id = going_on;
  perform private.queue_team_inactive_alerts();
  if exists (select 1 from public.push_events where kind = 'team_inactive' and user_id = o) then
    raise exception 'FAIL: the teacher was told about a quiet team after the deadline';
  end if;
  update public.projects set deadline = (now() at time zone 'Asia/Tokyo')::date where id = going_on;
  perform private.queue_team_inactive_alerts();
  if (select count(*) from public.push_events where kind = 'team_inactive' and user_id = o) <> 1 then
    raise exception 'FAIL: the teacher must hear about a quiet team until the deadline';
  end if;
end $$;

-- Deleting the account of whoever decided leaves the team its meeting. Checked
-- in the catalog, so this file never removes a row (the dry-run rule).
do $$
begin
  if not exists (
    select 1 from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
    where c.conrelid = 'public.meeting_polls'::regclass and c.contype = 'f'
      and a.attname = 'decided_by' and c.confdeltype = 'n'
  ) then
    raise exception 'FAIL: decided_by must be set null when the account goes';
  end if;
end $$;

select 'all RLS tests passed' as result;

rollback;
