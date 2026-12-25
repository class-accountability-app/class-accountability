-- =============================================================================
-- dry62.sql — dry run of 0062 with tests
-- =============================================================================
-- Paste this whole file into the Supabase dashboard's SQL editor and run it.
-- It is ONE transaction that ends in ROLLBACK: nothing is kept. Success is the
-- final row: result = 'dry run passed: 0062 with 2 tests'. A failure
-- shows 'FAIL: ...' instead.
-- Made from the migration, rls_calendar_feeds and rls_db_hardening (each
-- without its own begin/rollback, comment lines left out, each rolled back to
-- a savepoint). Regenerate it if any of those files change.
-- =============================================================================
begin;
set local lock_timeout = '10s';
create table public.calendar_feeds (
  user_id          uuid primary key references public.profiles(id) on delete cascade,
  token_hash       text not null unique,
  locale           text not null default 'ja',
  created_at       timestamptz not null default now(),
  last_fetched_at  timestamptz,
  constraint calendar_feeds_token_hash check (token_hash ~ '^[0-9a-f]{64}$'),
  constraint calendar_feeds_locale check (locale in ('ja', 'en'))
);
alter table public.calendar_feeds enable row level security;
create policy "read my own calendar feed"
  on public.calendar_feeds for select to authenticated
  using ( user_id = (select auth.uid()) );
create policy "turn off my own calendar feed"
  on public.calendar_feeds for delete to authenticated
  using ( user_id = (select auth.uid()) );
revoke all on public.calendar_feeds from public, anon, authenticated;
grant select (user_id, locale, created_at, last_fetched_at) on public.calendar_feeds to authenticated;
grant delete on public.calendar_feeds to authenticated;
create or replace function public.new_calendar_feed(p_locale text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  token text := encode(sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')), 'hex');
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  insert into public.calendar_feeds (user_id, token_hash, locale)
  values (
    auth.uid(),
    encode(sha256(convert_to(token, 'UTF8')), 'hex'),
    case when p_locale = 'en' then 'en' else 'ja' end
  )
  on conflict (user_id) do update
    set token_hash = excluded.token_hash,
        locale = excluded.locale,
        created_at = now(),
        last_fetched_at = null;
  return token;
end;
$$;
create or replace function public.calendar_feed_events(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  feed   public.calendar_feeds;
  today  date := (now() at time zone 'Asia/Tokyo')::date;
  events jsonb;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return null;
  end if;
  select * into feed from public.calendar_feeds f
  where f.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  if feed.user_id is null then
    return null;
  end if;
  if feed.last_fetched_at is null or feed.last_fetched_at < now() - interval '10 minutes' then
    update public.calendar_feeds f set last_fetched_at = now() where f.user_id = feed.user_id;
  end if;
  with my_projects as (
    select pr.*, p.class_id
    from public.pairing_members pm
    join public.pairings p on p.id = pm.pairing_id and p.status = 'active'
    join public.projects pr on pr.pairing_id = p.id and pr.status = 'active'
    where pm.user_id = feed.user_id
  ),
  found as (
    select 'due' as kind, t.id as ref_id, t.title, mp.title as project, mp.class_id,
           t.due as day, null::timestamptz as starts_at, null::integer as minutes
    from my_projects mp
    join public.project_tasks t on t.project_id = mp.id
    where t.owner_id = feed.user_id and t.status <> 'done' and t.due >= today - 30
    union all
    select 'meeting', m.id, m.title, mp.title, mp.class_id,
           (o.starts_at at time zone 'Asia/Tokyo')::date, o.starts_at, m.duration_minutes
    from my_projects mp
    join public.meeting_polls m on m.project_id = mp.id and m.status = 'confirmed'
    join public.meeting_poll_options o on o.id = m.chosen_option_id
    where (o.starts_at at time zone 'Asia/Tokyo')::date >= today - 30
    union all
    select 'checkin', mp.id, null, mp.title, mp.class_id,
           r.first_day + mp.checkin_every_days - 1, null, null
    from my_projects mp
    cross join lateral (
      select public.checkin_round_start(mp.start_date, mp.checkin_every_days, today)
             + k * mp.checkin_every_days as first_day
      from generate_series(0, 60) k
    ) r
    where r.first_day + mp.checkin_every_days - 1 <= least(coalesce(mp.deadline, today + 60), today + 60)
      and not exists (
        select 1 from public.project_checkins c
        where c.project_id = mp.id and c.user_id = feed.user_id and c.round_start = r.first_day
      )
  ),
  kept as (
    select * from found order by day, starts_at nulls first, kind, ref_id limit 200
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', k.kind, 'id', k.ref_id, 'title', k.title, 'project', k.project,
           'class_id', k.class_id, 'day', k.day, 'starts_at', k.starts_at, 'minutes', k.minutes
         ) order by k.day, k.starts_at nulls first, k.kind, k.ref_id), '[]'::jsonb)
    into events
  from kept k;
  return jsonb_build_object('locale', feed.locale, 'events', events);
end;
$$;
revoke execute on function public.new_calendar_feed(text) from public, anon;
grant execute on function public.new_calendar_feed(text) to authenticated;
revoke execute on function public.calendar_feed_events(text) from public;
grant execute on function public.calendar_feed_events(text) to anon, authenticated;
savepoint t;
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
  perform public.leave_pod('00000000-0000-4000-8000-0000000062f1');
  if public.calendar_feed_events(current_setting('test.token2'))->'events' <> '[]'::jsonb then
    raise exception 'FAIL: a team I left must not be in my feed';
  end if;
  delete from public.calendar_feeds where user_id = '00000000-0000-4000-8000-0000000062a1';
  if public.calendar_feed_events(current_setting('test.token2')) is not null then
    raise exception 'FAIL: a feed that is off must return nothing';
  end if;
end $$;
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
select 'dry run passed: 0062 with 2 tests' as result;
rollback;
