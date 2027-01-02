-- =============================================================================
-- 0076_meeting_news_and_reminders.sql — a meeting that is fixed or called off
-- is told, and reminders go only to people they are for (the author's go-ahead
-- of 2027-01-02)
-- =============================================================================
--
-- 1. WHO DECIDED, AND WHEN. meeting_polls gets decided_at and decided_by: set
--    by confirm_meeting_poll() and cancel_meeting_poll(), null while the poll
--    is open and for the ones decided before this migration. The board's
--    「前回から変わったこと」 and the page of a meeting that was called off read
--    them. Same readers as the rest of the poll: the team (0024). The teacher's
--    board doesn't return them (0046).
--
-- 2. TWO PUSHES. 'meeting_fixed' when a time is set, 'meeting_cancelled' when a
--    meeting that was fixed is called off: every member of the team except the
--    person who did it, and only while the time is still ahead. A poll without
--    a time yet that is called off pushes nobody (the board says it). The words
--    name the time, never the title. After calling off the chosen time is gone
--    from the poll, so ref_key carries it: '<poll>@<time in UTC>'.
--    The reminder of 1–24 hours before (0025) now waits until 6 hours after the
--    time was fixed, or both would arrive within minutes.
--
-- 3. REMINDERS THAT WERE WRONG.
--    - task_stalled and meeting_reminder also went out for a FINISHED project.
--    - checkin_due, task_stalled and weekly_digest also went to somebody who
--      told the team they are away (0049). They rest until that day is over. A
--      due date, a meeting and anything a person set off still arrive.
--    - team_inactive told the teacher every day about a project whose deadline
--      has passed. It stops at the deadline, like the check-in reminder.
--
-- Standalone after 0052. Deploy the send-nudge-push function that knows the two
-- new kinds BEFORE this migration, and apply this BEFORE the app that reads the
-- new columns is merged. Test: supabase/tests/rls_meeting_news.sql.
-- =============================================================================

-- 1. WHO DECIDED, AND WHEN ------------------------------------------------------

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

-- 2. TWO PUSHES -----------------------------------------------------------------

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
  -- A push must never stop a meeting from being fixed or called off.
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

-- 3. REMINDERS ------------------------------------------------------------------

-- As in 0025, but only for a project that is going on, and not within 6 hours
-- of the push that said the time was fixed.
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

-- As in 0025, but only for a project that is going on.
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

-- As in 0038, but a project past its deadline asks nothing of anyone any more.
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

-- お休み: what asks "how is it going?" rests. Nothing is stored for later: the
-- day after the break the jobs look again, as on any other day.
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
