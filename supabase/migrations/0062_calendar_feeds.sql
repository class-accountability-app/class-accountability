-- 0062: a calendar subscription (the author's choice of 2026-12-19, feature PR 4).
--
-- A student can get one private URL that Google Calendar, Apple Calendar or
-- Outlook reads by itself every few hours, so due dates, meetings and check-in
-- days appear next to their classes. Standalone: needs nothing after 0045.
--
-- A calendar app can't log in, so whoever holds the URL can read the feed.
-- That is why:
--   * the URL carries a long random token (244 bits), and only its sha256 is stored: a
--     copy of the table can't be turned back into a working URL, and the app
--     can show the URL only once, when it is made;
--   * a student has at most one feed; making a new one kills the old URL, and
--     deleting the row turns it off at once;
--   * the feed holds the owner's own things and titles only:
--       - due days of the tasks they own that are not done, in active projects
--         (from 30 days ago on);
--       - confirmed meetings of their teams' active projects (same window);
--       - the last day of each check-in round for the next 60 days, up to the
--         project's deadline, less a round they already checked in for (the
--         same day the 0033 reminder uses).
--     Never a teammate's name or task, a number, a note, poll votes, text or an
--     email. Leaving a team removes its events at the next read.
--
--   calendar_feeds              one row per student. They read when it was made
--                               and last read (never the hash) and may delete
--                               it. No client inserts or updates.
--   new_calendar_feed(locale)   makes or replaces the caller's feed and returns
--                               the raw token, once
--   calendar_feed_events(token) callable logged out, because calendar apps are.
--                               One JSON document, or null for an unknown
--                               token. Also stamps last_fetched_at (at most
--                               every 10 minutes), so 設定 can say the calendar
--                               is reading it.
--
-- Supabase's advisor will list calendar_feed_events as a security definer
-- function anon may run: by design, the token is the permission.
-- Test: supabase/tests/rls_calendar_feeds.sql.

create table public.calendar_feeds (
  user_id          uuid primary key references public.profiles(id) on delete cascade,
  token_hash       text not null unique,
  -- The language of the event titles, saved when the feed is made: a calendar
  -- app has no language cookie.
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
  -- Two random UUIDs hold 244 random bits; hashing them only makes the token
  -- one even string of 64 hex characters.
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
    -- This round and the ones that end within 60 days (a round is at least a day).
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
