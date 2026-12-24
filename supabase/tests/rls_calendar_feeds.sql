-- =============================================================================
-- rls_calendar_feeds.sql — tests for 0062 (the calendar subscription)
-- =============================================================================
-- ONE transaction that ends in ROLLBACK, like the other files here.
-- Success is the final row: result = 'all RLS tests passed'.
--
-- Cast (all @andrew.ac.jp): A, B teammates in team F; O the class's organizer.
-- Project J started two days ago, checks in every 4 days and is due in 10, so
-- its rounds end in 1, 5 and 9 days. Project D is finished.
-- =============================================================================

begin;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000062a1', 'rls-test-ca@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000062b2', 'rls-test-cb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000062e5', 'rls-test-co@andrew.ac.jp', 'authenticated', 'authenticated');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000062c1a5', 'RLS test class K', 'Test', 'test', '00000000-0000-4000-8000-0000000062e5');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000062a1', '00000000-0000-4000-8000-00000062c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000062b2', '00000000-0000-4000-8000-00000062c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000062e5', '00000000-0000-4000-8000-00000062c1a5', 'organizer')
on conflict (user_id, class_id) do nothing;
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000062f1', '00000000-0000-4000-8000-00000062c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000062f1', '00000000-0000-4000-8000-0000000062a1'),
  ('00000000-0000-4000-8000-0000000062f1', '00000000-0000-4000-8000-0000000062b2');

insert into public.projects (id, pairing_id, title, start_date, deadline, checkin_every_days, status, finished_at)
select v.id::uuid, '00000000-0000-4000-8000-0000000062f1', v.title, d.today - 2, d.today + 10, 4, v.status, v.finished_at
from (select (now() at time zone 'Asia/Tokyo')::date as today) d,
     (values ('00000000-0000-4000-8000-000000620001', 'J', 'active', null::timestamptz),
             ('00000000-0000-4000-8000-000000620002', 'D', 'done', now())) v(id, title, status, finished_at);

insert into public.project_tasks (id, project_id, title, owner_id, status, due)
select v.id::uuid, v.project::uuid, v.title, v.owner::uuid, v.status, d.today + v.days
from (select (now() at time zone 'Asia/Tokyo')::date as today) d,
     (values
       ('00000000-0000-4000-8000-000000620101', '00000000-0000-4000-8000-000000620001', 'MINE', '00000000-0000-4000-8000-0000000062a1', 'doing', 3),
       ('00000000-0000-4000-8000-000000620102', '00000000-0000-4000-8000-000000620001', 'MINE-LATE', '00000000-0000-4000-8000-0000000062a1', 'todo', -1),
       ('00000000-0000-4000-8000-000000620103', '00000000-0000-4000-8000-000000620001', 'MINE-DONE', '00000000-0000-4000-8000-0000000062a1', 'done', 4),
       ('00000000-0000-4000-8000-000000620104', '00000000-0000-4000-8000-000000620001', 'MINE-UNDATED', '00000000-0000-4000-8000-0000000062a1', 'todo', null),
       ('00000000-0000-4000-8000-000000620105', '00000000-0000-4000-8000-000000620001', 'THEIRS', '00000000-0000-4000-8000-0000000062b2', 'todo', 3),
       ('00000000-0000-4000-8000-000000620106', '00000000-0000-4000-8000-000000620001', 'NOBODYS', null, 'todo', 3),
       ('00000000-0000-4000-8000-000000620107', '00000000-0000-4000-8000-000000620002', 'FINISHED-PROJECT', '00000000-0000-4000-8000-0000000062a1', 'todo', 3)
     ) v(id, project, title, owner, status, days);

insert into public.meeting_polls (id, project_id, title, duration_minutes) values
  ('00000000-0000-4000-8000-000000620201', '00000000-0000-4000-8000-000000620001', 'MEET', 45),
  ('00000000-0000-4000-8000-000000620202', '00000000-0000-4000-8000-000000620001', 'STILL-OPEN', 30);
insert into public.meeting_poll_options (id, poll_id, starts_at) values
  ('00000000-0000-4000-8000-000000620301', '00000000-0000-4000-8000-000000620201', now() + interval '2 days'),
  ('00000000-0000-4000-8000-000000620302', '00000000-0000-4000-8000-000000620202', now() + interval '2 days');
update public.meeting_polls set status = 'confirmed', chosen_option_id = '00000000-0000-4000-8000-000000620301'
where id = '00000000-0000-4000-8000-000000620201';

-- As A: makes a feed; reads and can't forge the row; never sees the hash.
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000062a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  tok text := public.new_calendar_feed('en');
begin
  if tok !~ '^[0-9a-f]{64}$' then raise exception 'FAIL: the token has the wrong shape'; end if;
  perform set_config('test.token1', tok, true);
  if (select count(*) from (select user_id, created_at, last_fetched_at from public.calendar_feeds) f) <> 1 then
    raise exception 'FAIL: A should read their own feed row, and only that';
  end if;
  begin
    perform token_hash from public.calendar_feeds;
    raise exception 'FAIL: a client must not read the hash';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.calendar_feeds (user_id, token_hash)
    values ('00000000-0000-4000-8000-0000000062a1', repeat('a', 64));
    raise exception 'FAIL: a client must not insert a feed';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.calendar_feeds set locale = 'ja';
    raise exception 'FAIL: a client must not update a feed';
  exception when insufficient_privilege then null;
  end;
end $$;

-- As B (a teammate) and O (the organizer): A's row is invisible and stays.
do $$
declare
  u text;
  n integer;
begin
  foreach u in array array['00000000-0000-4000-8000-0000000062b2', '00000000-0000-4000-8000-0000000062e5'] loop
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', u), true);
    if exists (select user_id from public.calendar_feeds) then
      raise exception 'FAIL: % must not read A''s feed row', u;
    end if;
    delete from public.calendar_feeds where user_id = '00000000-0000-4000-8000-0000000062a1';
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'FAIL: % must not turn off A''s feed', u; end if;
  end loop;
end $$;

-- Logged out, as a calendar app: the token opens A's own events and no more.
reset role;
select set_config('request.jwt.claims', '', true);
do $$
begin
  if (select token_hash from public.calendar_feeds where user_id = '00000000-0000-4000-8000-0000000062a1')
     = current_setting('test.token1') then
    raise exception 'FAIL: the raw token must not be stored';
  end if;
end $$;
set local role anon;
do $$
declare
  today date := (now() at time zone 'Asia/Tokyo')::date;
  feed  jsonb := public.calendar_feed_events(current_setting('test.token1'));
  got   text;
begin
  if feed->>'locale' <> 'en' then raise exception 'FAIL: the feed should keep its language: %', feed; end if;
  select string_agg((e->>'kind') || ':' || coalesce(e->>'title', '-') || ':' || ((e->>'day')::date - today), ' '
                    order by e->>'kind', e->>'day')
    into got from jsonb_array_elements(feed->'events') e where e->>'kind' <> 'meeting';
  if got <> 'checkin:-:1 checkin:-:5 checkin:-:9 due:MINE-LATE:-1 due:MINE:3' then
    raise exception 'FAIL: wrong tasks or check-in days: %', got;
  end if;
  select string_agg((e->>'title') || ':' || (e->>'minutes'), ' ') into got
  from jsonb_array_elements(feed->'events') e where e->>'kind' = 'meeting';
  if got <> 'MEET:45' then raise exception 'FAIL: only the confirmed meeting belongs in the feed: %', got; end if;
  if feed::text like '%@andrew.ac.jp%' or feed::text like '%0000000062a1%' or feed::text like '%0000000062b2%' then
    raise exception 'FAIL: the feed leaked an email or a user id';
  end if;

  if public.calendar_feed_events(repeat('0', 64)) is not null
     or public.calendar_feed_events('') is not null
     or public.calendar_feed_events(null) is not null
     or public.calendar_feed_events(upper(current_setting('test.token1'))) is not null then
    raise exception 'FAIL: only the exact token may open a feed';
  end if;
  begin
    perform public.new_calendar_feed('ja');
    raise exception 'FAIL: anon must not make a feed';
  exception when insufficient_privilege then null;
  end;
  if has_function_privilege('anon', 'public.new_calendar_feed(text)', 'execute') then
    raise exception 'FAIL: anon must not have the grant to make a feed';
  end if;
  begin
    perform user_id from public.calendar_feeds;
    raise exception 'FAIL: anon must not read the table';
  exception when insufficient_privilege then null;
  end;
end $$;

-- After A checks in, this round's day goes away. The read was stamped.
reset role;
do $$
begin
  if (select last_fetched_at from public.calendar_feeds
      where user_id = '00000000-0000-4000-8000-0000000062a1') is null then
    raise exception 'FAIL: a read should stamp last_fetched_at';
  end if;
end $$;
insert into public.project_checkins (project_id, user_id, round_start, snapshot)
select id, '00000000-0000-4000-8000-0000000062a1', start_date, '[]'::jsonb
from public.projects where id = '00000000-0000-4000-8000-000000620001';
set local role anon;
do $$
declare
  n integer;
begin
  select count(*) into n
  from jsonb_array_elements(public.calendar_feed_events(current_setting('test.token1'))->'events') e
  where e->>'kind' = 'checkin';
  if n <> 2 then raise exception 'FAIL: a round already checked in for should go, got % left', n; end if;
end $$;

-- A resets: the old URL dies, the new one works, there is still one row.
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000062a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform set_config('test.token2', public.new_calendar_feed('anything'), true);
  if public.calendar_feed_events(current_setting('test.token1')) is not null then
    raise exception 'FAIL: a reset must kill the old token';
  end if;
  if public.calendar_feed_events(current_setting('test.token2'))->>'locale' <> 'ja' then
    raise exception 'FAIL: the new token should work, in Japanese for an unknown language';
  end if;
  if (select count(user_id) from public.calendar_feeds) <> 1 then
    raise exception 'FAIL: a student has at most one feed';
  end if;
  -- Leaving the team empties the feed but doesn't break it.
  perform public.leave_pod('00000000-0000-4000-8000-0000000062f1');
  if public.calendar_feed_events(current_setting('test.token2'))->'events' <> '[]'::jsonb then
    raise exception 'FAIL: a team I left must not be in my feed';
  end if;
  -- Turning it off.
  delete from public.calendar_feeds where user_id = '00000000-0000-4000-8000-0000000062a1';
  if public.calendar_feed_events(current_setting('test.token2')) is not null then
    raise exception 'FAIL: a feed that is off must return nothing';
  end if;
end $$;

-- Deleting the account takes the feed with it.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.calendar_feeds'::regclass and contype = 'f' and confdeltype = 'c'
      and confrelid = 'public.profiles'::regclass) then
    raise exception 'FAIL: the feed must cascade from profiles';
  end if;
end $$;

reset role;
select 'all RLS tests passed' as result;

rollback;
