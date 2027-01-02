-- =============================================================================
-- dry76.sql — dry run of 0076 with its tests
-- =============================================================================
-- Paste this whole file into the Supabase dashboard's SQL editor and run it.
-- It is ONE transaction that ends in ROLLBACK: nothing is kept. Success is the
-- final row: result = 'dry run passed: 0076 with 3 tests'. A failure shows
-- 'FAIL: ...' instead.
-- Made from the migration, rls_meeting_news, rls_push_events and rls_my_data
-- (without their own begin/rollback, comment lines left out). Regenerate it if
-- any of them changes.
-- =============================================================================
begin;
set local lock_timeout = '10s';
alter table public.meeting_polls
  add column decided_at timestamptz,
  add column decided_by uuid references public.profiles(id) on delete set null;
create index meeting_polls_decided_by_idx on public.meeting_polls (decided_by);
create or replace function public.confirm_meeting_poll(p_poll uuid, p_option uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  poll public.meeting_polls;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  select * into poll from meeting_polls where id = p_poll for update;
  if not found or not public.is_project_member(poll.project_id) then
    raise exception 'not a member of this project' using errcode = '42501';
  end if;
  if poll.status <> 'open' then
    raise exception 'this poll is no longer open' using errcode = 'SP012';
  end if;
  if not exists (select 1 from meeting_poll_options o where o.id = p_option and o.poll_id = p_poll) then
    raise exception 'that time is not part of this poll' using errcode = '42501';
  end if;
  update meeting_polls
  set status = 'confirmed', chosen_option_id = p_option, decided_at = now(), decided_by = auth.uid()
  where id = p_poll;
end;
$$;
create or replace function public.cancel_meeting_poll(p_poll uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  poll public.meeting_polls;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  select * into poll from meeting_polls where id = p_poll for update;
  if not found or not public.is_project_member(poll.project_id) then
    raise exception 'not a member of this project' using errcode = '42501';
  end if;
  if poll.status = 'cancelled' then
    raise exception 'this poll is no longer open' using errcode = 'SP012';
  end if;
  update meeting_polls
  set status = 'cancelled', chosen_option_id = null, decided_at = now(), decided_by = auth.uid()
  where id = p_poll;
end;
$$;
alter table public.push_events drop constraint push_events_kind_check;
alter table public.push_events add constraint push_events_kind_check
  check (kind in ('meeting_reminder', 'task_stalled', 'checkin_due', 'poll_vote_due', 'announcement',
                  'weekly_digest', 'team_inactive', 'task_due_soon', 'poll_created',
                  'meeting_fixed', 'meeting_cancelled'));
alter table public.push_events drop constraint push_events_ref_check;
alter table public.push_events add constraint push_events_ref_check check (
  (kind in ('meeting_reminder', 'poll_vote_due', 'poll_created', 'meeting_fixed', 'meeting_cancelled') and poll_id is not null and task_id is null and project_id is null and announcement_id is null and class_id is null)
  or (kind in ('task_stalled', 'task_due_soon') and task_id is not null and poll_id is null and project_id is null and announcement_id is null and class_id is null)
  or (kind in ('checkin_due', 'weekly_digest') and project_id is not null and poll_id is null and task_id is null and announcement_id is null and class_id is null)
  or (kind = 'announcement' and announcement_id is not null and poll_id is null and task_id is null and project_id is null and class_id is null)
  or (kind = 'team_inactive' and class_id is not null and poll_id is null and task_id is null and project_id is null and announcement_id is null)
);
create or replace function private.queue_meeting_news()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  news text := case
    when new.status = 'confirmed' then 'meeting_fixed'
    when new.status = 'cancelled' and old.status = 'confirmed' then 'meeting_cancelled'
  end;
begin
  if news is null then
    return null;
  end if;
  insert into public.push_events (user_id, kind, ref_key, poll_id)
  select pm.user_id, news,
         new.id::text || '@' || to_char(o.starts_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
         new.id
  from public.projects p
  join public.pairing_members pm on pm.pairing_id = p.pairing_id
  join public.meeting_poll_options o on o.id = coalesce(new.chosen_option_id, old.chosen_option_id)
  where p.id = new.project_id
    and p.status = 'active'
    and o.starts_at > now()
    and pm.user_id is distinct from new.decided_by
  on conflict (user_id, kind, ref_key) do nothing;
  perform private.send_push_events();
  return null;
exception when others then
  raise warning 'meeting push not queued (%)', sqlstate;
  return null;
end;
$$;
revoke execute on function private.queue_meeting_news() from public, anon, authenticated;
create trigger meeting_polls_news
  after update of status on public.meeting_polls
  for each row
  when (old.status is distinct from new.status)
  execute function private.queue_meeting_news();
create or replace function private.queue_meeting_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Asia/Tokyo')::date;
  n integer;
begin
  insert into public.push_events (user_id, kind, ref_key, poll_id, needs_checkin)
  select pm.user_id,
         'meeting_reminder',
         mp.id::text || '@' || o.starts_at::text,
         mp.id,
         not exists (
           select 1 from public.project_checkins c
           where c.project_id = pr.id
             and c.user_id = pm.user_id
             and c.round_start = public.checkin_round_start(pr.start_date, pr.checkin_every_days, today)
         )
  from public.meeting_polls mp
  join public.meeting_poll_options o on o.id = mp.chosen_option_id
  join public.projects pr on pr.id = mp.project_id
  join public.pairing_members pm on pm.pairing_id = pr.pairing_id
  where mp.status = 'confirmed'
    and pr.status = 'active'
    and (mp.decided_at is null or mp.decided_at <= now() - interval '6 hours')
    and o.starts_at > now() + interval '1 hour'
    and o.starts_at <= now() + interval '24 hours'
  on conflict (user_id, kind, ref_key) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;
create or replace function private.queue_stalled_tasks()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Asia/Tokyo')::date;
  n integer;
begin
  insert into public.push_events (user_id, kind, ref_key, task_id)
  select a.owner_id, 'task_stalled', a.id::text || '@' || a.last_at::text, a.id
  from (
    select t.id,
           t.owner_id,
           greatest(
             t.created_at,
             coalesce((select max(tp.logged_at) from public.task_progress tp where tp.task_id = t.id), t.created_at),
             coalesce((select s.last_changed_at from private.task_source_sync s where s.task_id = t.id), t.created_at)
           ) as last_at
    from public.project_tasks t
    join public.projects pr on pr.id = t.project_id
    where t.status <> 'done'
      and t.owner_id is not null
      and t.metric <> 'status'
      and pr.status = 'active'
      and (pr.deadline is null or pr.deadline >= today)
  ) a
  where a.last_at <= now() - interval '3 days'
  on conflict (user_id, kind, ref_key) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;
create or replace function private.queue_team_inactive_alerts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Asia/Tokyo')::date;
  n integer;
begin
  insert into public.push_events (user_id, kind, ref_key, class_id)
  select cm.user_id, 'team_inactive', p.class_id::text || '@' || today::text, p.class_id
  from public.pairings p
  join public.projects pr on pr.pairing_id = p.id and pr.status = 'active'
  join public.class_memberships cm on cm.class_id = p.class_id and cm.role = 'organizer'
  where p.status = 'active'
    and (pr.deadline is null or pr.deadline >= today)
    and pr.created_at < now() - interval '7 days'
    and not exists (
      select 1 from public.task_progress tp
      join public.project_tasks t on t.id = tp.task_id
      where t.project_id = pr.id and tp.logged_at > now() - interval '7 days'
    )
    and not exists (
      select 1 from public.project_checkins c
      where c.project_id = pr.id and c.created_at > now() - interval '7 days'
    )
  group by cm.user_id, p.class_id
  on conflict (user_id, kind, ref_key) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;
create or replace function private.skip_away_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind in ('checkin_due', 'task_stalled', 'weekly_digest')
     and exists (
       select 1 from public.member_presence mp
       where mp.user_id = new.user_id
         and mp.away_until >= (now() at time zone 'Asia/Tokyo')::date
     ) then
    return null;
  end if;
  return new;
end;
$$;
revoke execute on function private.skip_away_push() from public, anon, authenticated;
create trigger push_events_skip_away
  before insert on public.push_events
  for each row execute function private.skip_away_push();
savepoint one_test;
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
create function pg_temp.told(p_kind text, p_poll uuid) returns text language sql as $$
  select coalesce(string_agg(right(user_id::text, 2), ',' order by user_id), '')
  from public.push_events where kind = p_kind and poll_id = p_poll;
$$;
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
  begin
    insert into public.push_events (user_id, kind, ref_key) values (c, 'meeting_fixed', 'no-poll');
    raise exception 'FAIL: news without its meeting was saved';
  exception when check_violation then null;
  end;
end $$;
update public.projects set status = 'done', finished_at = now() where id = '00000000-0000-4000-8000-000000760002';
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
  perform private.queue_task_due_pushes();
  if not exists (select 1 from public.push_events where kind = 'task_due_soon' and task_id = '00000000-0000-4000-8000-000000760102') then
    raise exception 'FAIL: B must hear about tomorrow''s due date, away or not';
  end if;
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
reset role;
rollback to savepoint one_test;
savepoint one_test;
do $$
begin
  perform private.queue_meeting_reminders();
  perform private.queue_stalled_tasks();
end $$;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000025a1', 'rls-test-pa@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000025b2', 'rls-test-pb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000025c3', 'rls-test-pc@andrew.ac.jp', 'authenticated', 'authenticated');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000025c1a5', 'RLS test class K', 'Test', 'test',
   '00000000-0000-4000-8000-0000000025c3');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000025a1', '00000000-0000-4000-8000-00000025c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000025b2', '00000000-0000-4000-8000-00000025c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000025c3', '00000000-0000-4000-8000-00000025c1a5', 'student');
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000025f1', '00000000-0000-4000-8000-00000025c1a5'),
  ('00000000-0000-4000-8000-0000000025f2', '00000000-0000-4000-8000-00000025c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000025f1', '00000000-0000-4000-8000-0000000025a1'),
  ('00000000-0000-4000-8000-0000000025f1', '00000000-0000-4000-8000-0000000025b2'),
  ('00000000-0000-4000-8000-0000000025f2', '00000000-0000-4000-8000-0000000025c3');
insert into public.projects (id, pairing_id, title, created_by, start_date, deadline) values
  ('00000000-0000-4000-8000-000000250001', '00000000-0000-4000-8000-0000000025f1', 'Group talk',
   '00000000-0000-4000-8000-0000000025a1', (now() at time zone 'Asia/Tokyo')::date, null),
  ('00000000-0000-4000-8000-000000250002', '00000000-0000-4000-8000-0000000025f2', 'Finished group',
   '00000000-0000-4000-8000-0000000025c3', (now() at time zone 'Asia/Tokyo')::date - 20,
   (now() at time zone 'Asia/Tokyo')::date - 2);
insert into public.project_tasks (id, project_id, title, owner_id, metric, unit, target_amount, status, created_at) values
  ('00000000-0000-4000-8000-000000250101', '00000000-0000-4000-8000-000000250001', 'Slides',
   '00000000-0000-4000-8000-0000000025a1', 'count', 'slides', 10, 'doing', now() - interval '10 days'),
  ('00000000-0000-4000-8000-000000250102', '00000000-0000-4000-8000-000000250001', 'Script',
   '00000000-0000-4000-8000-0000000025a1', 'characters', null, 2400, 'doing', now() - interval '10 days'),
  ('00000000-0000-4000-8000-000000250103', '00000000-0000-4000-8000-000000250001', 'Outline',
   '00000000-0000-4000-8000-0000000025a1', 'count', 'pages', 2, 'done', now() - interval '10 days'),
  ('00000000-0000-4000-8000-000000250104', '00000000-0000-4000-8000-000000250001', 'Book a room',
   '00000000-0000-4000-8000-0000000025a1', 'status', null, null, 'todo', now() - interval '10 days'),
  ('00000000-0000-4000-8000-000000250105', '00000000-0000-4000-8000-000000250001', 'Handout',
   null, 'count', 'pages', 1, 'todo', now() - interval '10 days'),
  ('00000000-0000-4000-8000-000000250106', '00000000-0000-4000-8000-000000250001', 'Data',
   '00000000-0000-4000-8000-0000000025b2', 'count', 'rows', 100, 'todo', now() - interval '10 days'),
  ('00000000-0000-4000-8000-000000250107', '00000000-0000-4000-8000-000000250002', 'Report',
   '00000000-0000-4000-8000-0000000025c3', 'characters', null, 1000, 'doing', now() - interval '10 days');
insert into public.task_progress (task_id, user_id, progress_value, logged_at) values
  ('00000000-0000-4000-8000-000000250101', '00000000-0000-4000-8000-0000000025a1', 3, now() - interval '4 days'),
  ('00000000-0000-4000-8000-000000250102', '00000000-0000-4000-8000-0000000025a1', 400, now() - interval '1 day');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000025a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin perform 1 from public.push_events; raise exception 'FAIL: a student read push_events';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.push_events (user_id, kind, ref_key, task_id)
    values ('00000000-0000-4000-8000-0000000025b2', 'task_stalled', 'x', '00000000-0000-4000-8000-000000250106');
    raise exception 'FAIL: a student queued a push';
  exception when insufficient_privilege then null; end;
  begin perform private.queue_meeting_reminders(); raise exception 'FAIL: a student ran queue_meeting_reminders';
  exception when insufficient_privilege then null; end;
  begin perform private.queue_stalled_tasks(); raise exception 'FAIL: a student ran queue_stalled_tasks';
  exception when insufficient_privilege then null; end;
  begin perform private.send_push_events(); raise exception 'FAIL: a student ran send_push_events';
  exception when insufficient_privilege then null; end;
end $$;
do $$
declare
  p constant uuid := '00000000-0000-4000-8000-000000250001';
  poll uuid;
begin
  poll := public.create_meeting_poll(p, 'Soon', 30, null, array[now() + interval '3 hours', now() + interval '5 hours']);
  perform public.confirm_meeting_poll(poll, (select id from public.meeting_poll_options where poll_id = poll order by starts_at limit 1));
  perform set_config('test.soon', poll::text, true);
  poll := public.create_meeting_poll(p, 'Now', 30, null, array[now() + interval '30 minutes', now() + interval '6 hours']);
  perform public.confirm_meeting_poll(poll, (select id from public.meeting_poll_options where poll_id = poll order by starts_at limit 1));
  poll := public.create_meeting_poll(p, 'Later', 30, null, array[now() + interval '30 hours', now() + interval '40 hours']);
  perform public.confirm_meeting_poll(poll, (select id from public.meeting_poll_options where poll_id = poll order by starts_at limit 1));
  poll := public.create_meeting_poll(p, 'Off', 30, null, array[now() + interval '4 hours', now() + interval '7 hours']);
  perform public.confirm_meeting_poll(poll, (select id from public.meeting_poll_options where poll_id = poll order by starts_at limit 1));
  perform public.cancel_meeting_poll(poll);
  perform public.submit_checkin(p, null);
end $$;
reset role;
set local role anon;
do $$
begin
  begin perform 1 from public.push_events; raise exception 'FAIL: anon read push_events';
  exception when insufficient_privilege then null; end;
  begin perform private.queue_stalled_tasks(); raise exception 'FAIL: anon ran queue_stalled_tasks';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$
declare
  a    constant uuid := '00000000-0000-4000-8000-0000000025a1';
  b    constant uuid := '00000000-0000-4000-8000-0000000025b2';
  soon constant uuid := current_setting('test.soon')::uuid;
  n    integer;
begin
  n := private.queue_meeting_reminders();
  if n <> 0 then raise exception 'FAIL: % reminders right after the time was fixed', n; end if;
  update public.meeting_polls set decided_at = now() - interval '7 hours'
  where decided_at is not null and project_id = '00000000-0000-4000-8000-000000250001';
  n := private.queue_meeting_reminders();
  if n <> 2 then raise exception 'FAIL: expected 2 meeting reminders, got %', n; end if;
  if (select count(*) from public.push_events where kind = 'meeting_reminder' and user_id in (a, b) and poll_id <> soon) <> 0 then
    raise exception 'FAIL: a reminder was queued for a meeting too soon, too far or called off';
  end if;
  if (select needs_checkin from public.push_events where kind = 'meeting_reminder' and user_id = a)
     or not (select needs_checkin from public.push_events where kind = 'meeting_reminder' and user_id = b) then
    raise exception 'FAIL: needs_checkin is wrong (A checked in, B did not)';
  end if;
  n := private.queue_meeting_reminders();
  if n <> 0 then raise exception 'FAIL: the same meeting was queued twice'; end if;
  n := private.queue_stalled_tasks();
  if n <> 2 then raise exception 'FAIL: expected 2 stalled-task pushes, got %', n; end if;
  if not exists (select 1 from public.push_events where kind = 'task_stalled' and user_id = a
                  and task_id = '00000000-0000-4000-8000-000000250101')
     or not exists (select 1 from public.push_events where kind = 'task_stalled' and user_id = b
                  and task_id = '00000000-0000-4000-8000-000000250106') then
    raise exception 'FAIL: the stalled pushes are not for the right task and owner';
  end if;
  if exists (select 1 from public.push_events e join public.project_tasks t on t.id = e.task_id
              where e.kind = 'task_stalled' and e.user_id <> t.owner_id) then
    raise exception 'FAIL: a stalled push went to someone other than the owner';
  end if;
  n := private.queue_stalled_tasks();
  if n <> 0 then raise exception 'FAIL: the same stall was queued twice'; end if;
  insert into public.task_progress (task_id, user_id, progress_value, logged_at)
  values ('00000000-0000-4000-8000-000000250101', a, 1, now() - interval '3 days 1 hour');
  n := private.queue_stalled_tasks();
  if n <> 1 then raise exception 'FAIL: a new stall after progress was not queued (got %)', n; end if;
  begin
    insert into public.push_events (user_id, kind, ref_key, task_id)
    values (a, 'meeting_reminder', 'bad', '00000000-0000-4000-8000-000000250101');
    raise exception 'FAIL: a meeting reminder without a poll was saved';
  exception when check_violation then null;
  end;
  delete from public.project_tasks where id = '00000000-0000-4000-8000-000000250106';
  if exists (select 1 from public.push_events where task_id = '00000000-0000-4000-8000-000000250106') then
    raise exception 'FAIL: a deleted task''s push stayed';
  end if;
  delete from public.meeting_polls where id = soon;
  if exists (select 1 from public.push_events where poll_id = soon) then
    raise exception 'FAIL: a deleted poll''s reminders stayed';
  end if;
  delete from auth.users where id = a;
  if exists (select 1 from public.push_events where user_id = a) then
    raise exception 'FAIL: a deleted account''s pushes stayed';
  end if;
end $$;
reset role;
rollback to savepoint one_test;
savepoint one_test;
do $$
declare
  missing text;
begin
  select string_agg(c.conrelid::regclass || '.' || a.attname, ', ') into missing
  from pg_constraint c
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
  join pg_class r on r.oid = c.conrelid
  join pg_namespace n on n.oid = r.relnamespace
  where c.contype = 'f' and n.nspname in ('public', 'private')
    and c.confrelid in ('public.profiles'::regclass, 'auth.users'::regclass)
    and (n.nspname || '.' || r.relname || '.' || a.attname) <> all (array[
      'public.profiles.id', 'public.class_memberships.user_id', 'public.pairing_members.user_id',
      'public.pod_invitations.inviter_id', 'public.pod_invitations.invitee_id', 'public.projects.created_by',
      'public.project_tasks.owner_id', 'public.task_sources.linked_by', 'public.task_progress.user_id',
      'public.project_checkins.user_id', 'public.task_documents.user_id', 'public.meeting_polls.created_by',
      'public.meeting_poll_votes.user_id', 'public.project_links.added_by', 'public.nudges.from_user_id',
      'public.nudges.to_user_id', 'public.member_presence.user_id', 'public.calendar_feeds.user_id',
      'public.push_subscriptions.user_id', 'public.class_announcements.created_by', 'public.class_plans.organizer_id',
      'private.google_credentials.user_id', 'private.research_excluded_users.user_id',
      'private.organizer_licenses.user_id', 'private.payments.organizer_id',
      'public.classes.created_by', 'public.meeting_notes.updated_by', 'public.meeting_polls.decided_by',
      'public.push_events.user_id', 'private.google_sync_requests.user_id',
      'private.daily_use.user_id'
    ]);
  if missing is not null then raise exception 'FAIL: my_data() says nothing about %', missing; end if;
end $$;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000067a1', 'rls-test-da@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000067b2', 'rls-test-db@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000067e5', 'rls-test-do@andrew.ac.jp', 'authenticated', 'authenticated');
update public.profiles set display_name = 'MINE-NAME' where id = '00000000-0000-4000-8000-0000000067a1';
update public.profiles set display_name = 'THEIRS-NAME' where id = '00000000-0000-4000-8000-0000000067b2';
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000067c1a5', 'RLS test class M', 'Test', 'test', '00000000-0000-4000-8000-0000000067e5');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000067a1', '00000000-0000-4000-8000-00000067c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000067b2', '00000000-0000-4000-8000-00000067c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000067e5', '00000000-0000-4000-8000-00000067c1a5', 'organizer')
on conflict (user_id, class_id) do nothing;
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000067f1', '00000000-0000-4000-8000-00000067c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000067f1', '00000000-0000-4000-8000-0000000067a1'),
  ('00000000-0000-4000-8000-0000000067f1', '00000000-0000-4000-8000-0000000067b2');
insert into public.projects (id, pairing_id, title, start_date, deadline, checkin_every_days)
select '00000000-0000-4000-8000-000000670001', '00000000-0000-4000-8000-0000000067f1', 'J', d.today - 2, d.today + 10, 4
from (select (now() at time zone 'Asia/Tokyo')::date as today) d;
insert into public.project_tasks (id, project_id, title, owner_id, metric, unit, status) values
  ('00000000-0000-4000-8000-000000670101', '00000000-0000-4000-8000-000000670001', 'MINE-TASK', '00000000-0000-4000-8000-0000000067a1', 'count', 'p', 'doing'),
  ('00000000-0000-4000-8000-000000670102', '00000000-0000-4000-8000-000000670001', 'THEIRS-TASK', '00000000-0000-4000-8000-0000000067b2', 'count', 'p', 'doing');
insert into public.project_tasks (id, project_id, title, owner_id, metric, input_mode, source) values
  ('00000000-0000-4000-8000-000000670103', '00000000-0000-4000-8000-000000670001', 'MINE-SCRIPT', '00000000-0000-4000-8000-0000000067a1', 'characters', 'document', 'document'),
  ('00000000-0000-4000-8000-000000670104', '00000000-0000-4000-8000-000000670001', 'THEIRS-SCRIPT', '00000000-0000-4000-8000-0000000067b2', 'characters', 'document', 'document');
insert into public.task_documents (task_id, user_id, content, char_count) values
  ('00000000-0000-4000-8000-000000670103', '00000000-0000-4000-8000-0000000067a1', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"MINE-TEXT"}]}]}', 9),
  ('00000000-0000-4000-8000-000000670104', '00000000-0000-4000-8000-0000000067b2', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"THEIRS-TEXT"}]}]}', 11);
insert into public.task_progress (task_id, user_id, progress_value, note, client_id) values
  ('00000000-0000-4000-8000-000000670101', '00000000-0000-4000-8000-0000000067a1', 3, 'MINE-MEMO', gen_random_uuid()),
  ('00000000-0000-4000-8000-000000670102', '00000000-0000-4000-8000-0000000067b2', 4, 'THEIRS-MEMO', gen_random_uuid());
insert into public.project_checkins (project_id, user_id, round_start, note, snapshot)
select '00000000-0000-4000-8000-000000670001', v.who::uuid, (now() at time zone 'Asia/Tokyo')::date - 2, v.note,
       jsonb_build_array(jsonb_build_object('task_id', v.task, 'title', v.title, 'metric', 'count', 'unit', 'p', 'target_amount', null, 'total', 3, 'status', 'doing'))
from (values
  ('00000000-0000-4000-8000-0000000067a1', 'MINE-CHECKIN', '00000000-0000-4000-8000-000000670101', 'MINE-TASK'),
  ('00000000-0000-4000-8000-0000000067b2', 'THEIRS-CHECKIN', '00000000-0000-4000-8000-000000670102', 'THEIRS-TASK')) v(who, note, task, title);
insert into public.project_links (project_id, title, url, added_by) values
  ('00000000-0000-4000-8000-000000670001', 'MINE-LINK', 'https://example.com/a', '00000000-0000-4000-8000-0000000067a1'),
  ('00000000-0000-4000-8000-000000670001', 'THEIRS-LINK', 'https://example.com/b', '00000000-0000-4000-8000-0000000067b2');
insert into public.nudges (from_user_id, to_user_id, pairing_id, type, content) values
  ('00000000-0000-4000-8000-0000000067a1', '00000000-0000-4000-8000-0000000067b2', '00000000-0000-4000-8000-0000000067f1', 'reaction', 'MINE-NUDGE'),
  ('00000000-0000-4000-8000-0000000067b2', '00000000-0000-4000-8000-0000000067a1', '00000000-0000-4000-8000-0000000067f1', 'reaction', 'THEIRS-NUDGE');
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, locale, user_agent) values
  ('00000000-0000-4000-8000-0000000067a1', 'https://fcm.googleapis.com/fcm/send/SECRET-ENDPOINT', repeat('k', 87), repeat('s', 22), 'ja', 'MINE-PHONE');
insert into private.google_credentials (user_id, refresh_token_enc) values
  ('00000000-0000-4000-8000-0000000067a1', 'SECRET-TOKEN');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000067a1","role":"authenticated"}', true);
set local role authenticated;
select public.leave_pod('00000000-0000-4000-8000-0000000067f1');
do $$
declare
  mine jsonb := public.my_data();
  word text;
begin
  foreach word in array array['rls-test-da@andrew.ac.jp', 'MINE-NAME', 'MINE-TEXT', 'MINE-MEMO', 'MINE-CHECKIN',
                              'MINE-LINK', 'MINE-NUDGE', 'MINE-PHONE', 'RLS test class M'] loop
    if position(word in mine::text) = 0 then raise exception 'FAIL: % is missing from my own copy', word; end if;
  end loop;
  if mine::text ~ 'THEIRS' or mine::text ~ 'rls-test-d[bo]' then
    raise exception 'FAIL: a teammate''s data is in my copy';
  end if;
  if mine::text ~ 'SECRET' then raise exception 'FAIL: a key is in the copy'; end if;
  if mine::text ~ '00000000-0000-4000-8000' then raise exception 'FAIL: an id is in the copy'; end if;
  if (mine ->> 'nudges_received')::int <> 1 then raise exception 'FAIL: the nudge A got should be counted'; end if;
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000067b2","role":"authenticated"}', true);
do $$
declare
  theirs text := public.my_data()::text;
begin
  if theirs !~ 'THEIRS-TEXT' or theirs !~ 'THEIRS-TASK' then raise exception 'FAIL: B should get B''s own data'; end if;
  if theirs ~ 'MINE' then raise exception 'FAIL: A''s data is in B''s copy'; end if;
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000067e5","role":"authenticated"}', true);
do $$
declare
  organizers text := public.my_data()::text;
begin
  if organizers !~ '"role": "organizer"' then raise exception 'FAIL: O''s class is missing'; end if;
  if organizers ~ 'MINE|THEIRS' then raise exception 'FAIL: a student''s data is in the teacher''s copy'; end if;
end $$;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
do $$
begin
  perform public.my_data();
  raise exception 'FAIL: anon must not call my_data';
exception when insufficient_privilege then null;
end $$;
reset role;
reset role;
rollback to savepoint one_test;
select 'dry run passed: 0076 with 3 tests' as result;
rollback;
