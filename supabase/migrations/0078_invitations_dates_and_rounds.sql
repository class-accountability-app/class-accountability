-- =============================================================================
-- 0078_invitations_dates_and_rounds.sql — an invitation that can't be turned
-- into another one, days that exist, and a check-in round that goes on when the
-- rhythm changes (the author's go-ahead of 2027-01-02)
-- =============================================================================
--
-- 1. INVITATIONS. Whoever may answer an invitation (0003) could change every
--    column of it, because the UPDATE right was for the whole table. A student
--    could put another team of the class into their own invitation, accept it
--    with accept_pod_invitation(), and read that team's project. Now an
--    invitation can only be declined from outside; accepting stays the
--    function's work. Sending one may no longer set its state or its date, and
--    the team has to be a team of the class it names.
--
-- 2. DAYS THAT EXIST. A year with five digits (20270), which a computer's date
--    field lets through, made the board an error page for the whole team. The
--    app checks it; here every day a page shows has to be in 2020–2099, also for
--    'infinity'. A poll's times are within a year, as change_meeting_time()
--    (0077) has it.
--
-- 3. ANOTHER RHYTHM. Rounds were counted from the project's first day, so going
--    from every 4 to every 7 days made the running round begin on another day:
--    whoever had shared was asked again, and what they had shared left the list.
--    Now projects.checkin_from is the day the rhythm counts from. A change keeps
--    the running round running, and who has shared in it has shared. The first
--    day of the project itself never changes (0063).
--
-- 4. TWO PEOPLE START THE PROJECT. Since a team may have several projects
--    (2026-11-13) nothing stopped two teammates who pressed the button at the
--    same moment from starting two. start_project() is told how many the page
--    showed and refuses when there is one more by now (SP030). The project and
--    its tasks are saved together or not at all. A template's tasks go in only
--    while the project has none, also for two at once.
--
-- 5. SENT ONCE. When the answer to a save is lost on the way, people press again.
--    As ＋記録 has done since 0014, a new task, 声かけ and class now bring their
--    own id, so the second one is the same row. Three functions take it as p_id:
--    an announcement, a poll and a class project, which tell or reach everybody.
--
-- 6. THE CALENDAR of a closed class. Home and the reminders leave such a class out
--    (0064), the private calendar didn't. Due days and check-in days go, fixed
--    meetings stay, as 0064 has it. Each entry names its project, so its link can
--    open that one.
--
-- Apply BEFORE the app that uses it is merged; the app before it keeps working
-- (the new parameters have defaults). The Edge Function works before and after.
--
-- Custom error: SP030 "the team has just started a project". lib/errors.ts maps it.
-- Test: supabase/tests/rls_invitations_dates_rounds.sql.
-- =============================================================================

-- 1. INVITATIONS ----------------------------------------------------------------

revoke insert, update on public.pod_invitations from public, anon, authenticated;
grant insert (id, pod_id, class_id, inviter_id, invitee_id, kind) on public.pod_invitations to authenticated;
grant update (status) on public.pod_invitations to authenticated;

alter policy "act on an invitation" on public.pod_invitations
  using (
    status = 'pending'
    and (
      (kind = 'invite' and invitee_id = (select auth.uid()))
      or (kind = 'request' and public.is_pod_member(pod_id))
    )
  )
  with check (
    status = 'declined'
    and (
      (kind = 'invite' and invitee_id = (select auth.uid()))
      or (kind = 'request' and public.is_pod_member(pod_id))
    )
  );

create function private.check_invitation_class()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.pairings p where p.id = new.pod_id and p.class_id = new.class_id
  ) then
    raise exception 'this team is not in this class' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function private.check_invitation_class() from public, anon, authenticated;

create trigger pod_invitations_check_class
  before insert on public.pod_invitations
  for each row execute function private.check_invitation_class();

-- 2. DAYS THAT EXIST --------------------------------------------------------------

alter table public.project_tasks
  add constraint project_tasks_due_year check (due between date '2020-01-01' and date '2099-12-31');
alter table public.projects
  add constraint projects_deadline_year check (deadline between date '2020-01-01' and date '2099-12-31'),
  add constraint projects_start_year check (start_date between date '2020-01-01' and date '2099-12-31');
alter table public.class_projects
  add constraint class_projects_deadline_year check (deadline between date '2020-01-01' and date '2099-12-31');
alter table public.class_milestones
  add constraint class_milestones_due_year check (due between date '2020-01-01' and date '2099-12-31');

-- 3. ANOTHER RHYTHM ---------------------------------------------------------------

alter table public.projects add column checkin_from date;
update public.projects set checkin_from = start_date;
alter table public.projects alter column checkin_from set not null;

-- Only the database sets checkin_from. In a new project it is the first day. When
-- the rhythm changes it is the first day of the round that runs today, and what
-- was shared in the running round stays shared: the new round starts on the same
-- day, or later if the new rhythm is shorter than the days gone by, and then the
-- check-ins move with it.
create function private.keep_checkin_round()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  today   date := public.tokyo_today();
  running date;
begin
  if tg_op = 'INSERT' then
    new.checkin_from := new.start_date;
    return new;
  end if;
  new.checkin_from := old.checkin_from;
  if new.checkin_every_days = old.checkin_every_days then
    return new;
  end if;
  running := public.checkin_round_start(old.checkin_from, old.checkin_every_days, today);
  new.checkin_from := public.checkin_round_start(running, new.checkin_every_days, today);
  if new.checkin_from <> running then
    update public.project_checkins set round_start = new.checkin_from
    where project_id = old.id and round_start = running;
  end if;
  return new;
end;
$$;
revoke execute on function private.keep_checkin_round() from public, anon, authenticated;

create trigger projects_keep_checkin_round
  before insert or update on public.projects
  for each row execute function private.keep_checkin_round();

-- The functions that count rounds, from checkin_from now. Nothing else in them
-- changes: submit_checkin (0022), update_checkin_note (0066),
-- queue_checkin_reminders (0033), queue_meeting_reminders (0076) and
-- class_team_summary (0045).

create or replace function public.submit_checkin(p_project uuid, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me        uuid := auth.uid();
  proj      public.projects;
  today     date := (now() at time zone 'Asia/Tokyo')::date;
  round_day date;
  snap      jsonb;
  clean     text := nullif(btrim(p_note), '');
  new_id    uuid;
begin
  if me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;

  select * into proj from projects where id = p_project;
  if not found or not exists (
    select 1 from pairing_members pm where pm.pairing_id = proj.pairing_id and pm.user_id = me
  ) then
    raise exception 'not a member of this project' using errcode = '42501';
  end if;

  if clean is not null and char_length(clean) > 280 then
    raise exception 'note too long' using errcode = '23514';
  end if;

  round_day := public.checkin_round_start(proj.checkin_from, proj.checkin_every_days, today);

  select coalesce(jsonb_agg(
           jsonb_build_object(
             'task_id', t.id,
             'title', t.title,
             'metric', t.metric,
             'unit', t.unit,
             'target_amount', t.target_amount,
             'total', case when t.metric = 'status' then null
                           else (select coalesce(sum(tp.progress_value), 0)
                                 from task_progress tp where tp.task_id = t.id) end,
             'status', t.status
           ) order by t.position, t.created_at), '[]'::jsonb)
    into snap
    from project_tasks t
   where t.project_id = p_project and t.owner_id = me;

  begin
    insert into project_checkins (project_id, user_id, round_start, note, snapshot)
    values (p_project, me, round_day, clean, snap)
    returning id into new_id;
  exception when unique_violation then
    raise exception 'already checked in this round' using errcode = 'SP008';
  end;

  return new_id;
end;
$$;

create or replace function public.update_checkin_note(p_checkin uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me    uuid := auth.uid();
  mine  public.project_checkins;
  proj  public.projects;
  clean text := nullif(btrim(p_note), '');
begin
  select * into mine from public.project_checkins c where c.id = p_checkin and c.user_id = me;
  if not found or not public.is_project_member(mine.project_id) then
    raise exception 'not your check-in' using errcode = '42501';
  end if;

  select * into proj from public.projects p where p.id = mine.project_id;
  if proj.status = 'done' then
    raise exception 'the project is finished' using errcode = 'SP016';
  end if;
  if mine.round_start < public.checkin_round_start(proj.checkin_from, proj.checkin_every_days, public.tokyo_today())
                        - proj.checkin_every_days then
    raise exception 'this check-in is too old to change' using errcode = '42501';
  end if;
  if char_length(clean) > 280 then
    raise exception 'note too long' using errcode = '23514';
  end if;

  update public.project_checkins c set note = clean where c.id = mine.id;
end;
$$;

create or replace function private.queue_checkin_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Asia/Tokyo')::date;
  n integer;
begin
  insert into public.push_events (user_id, kind, ref_key, project_id)
  select pm.user_id,
         'checkin_due',
         pr.id::text || '@' || public.checkin_round_start(pr.checkin_from, pr.checkin_every_days, today)::text,
         pr.id
  from public.projects pr
  join public.pairing_members pm on pm.pairing_id = pr.pairing_id
  where pr.status = 'active'
    and (pr.deadline is null or pr.deadline >= today)
    and today >= pr.start_date
    and public.checkin_round_start(pr.checkin_from, pr.checkin_every_days, today) + pr.checkin_every_days - 1 = today
    and not exists (
      select 1 from public.project_checkins c
      where c.project_id = pr.id
        and c.user_id = pm.user_id
        and c.round_start = public.checkin_round_start(pr.checkin_from, pr.checkin_every_days, today)
    )
  on conflict (user_id, kind, ref_key) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;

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
             and c.round_start = public.checkin_round_start(pr.checkin_from, pr.checkin_every_days, today)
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

create or replace function public.class_team_summary(p_class uuid)
returns table (
  team_no integer,
  members integer,
  has_project boolean,
  start_date date,
  deadline date,
  task_count integer,
  percent integer,
  last_activity timestamptz,
  checkins_this_round integer,
  project_title text
)
language sql
security definer
set search_path = public
stable
as $$
  with caller_is_organizer as (
    select exists (
      select 1 from class_memberships cm
      where cm.class_id = p_class and cm.user_id = auth.uid() and cm.role = 'organizer'
    ) as ok
  ),
  pods as (
    select p.id, row_number() over (order by p.created_at, p.id)::integer as team_no
    from pairings p
    where p.class_id = p_class and p.status = 'active'
      and (select ok from caller_is_organizer)
  ),
  active_projects as (
    select pr.* from projects pr join pods on pods.id = pr.pairing_id where pr.status = 'active'
  ),
  task_totals as (
    select t.project_id, t.id, t.metric, t.status, t.target_amount,
           coalesce(sum(tp.progress_value), 0) as total, max(tp.logged_at) as last_logged
    from project_tasks t
    join active_projects pr on pr.id = t.project_id
    left join task_progress tp on tp.task_id = t.id
    group by t.id
  ),
  per_project as (
    select project_id,
           count(*)::integer as task_count,
           round(100 * avg(
             case
               when status = 'done' then 1
               when metric <> 'status' and target_amount is not null then least(greatest(total / target_amount, 0), 1)
               when status = 'doing' then 0.5
               else 0
             end
           ))::integer as percent,
           max(last_logged) as last_logged
    from task_totals
    group by project_id
  )
  select
    pods.team_no,
    (select count(*)::integer from pairing_members pm where pm.pairing_id = pods.id),
    pr.id is not null,
    pr.start_date,
    pr.deadline,
    coalesce(pp.task_count, 0),
    coalesce(pp.percent, 0),
    greatest(pp.last_logged, (select max(c.created_at) from project_checkins c where c.project_id = pr.id)),
    case when pr.id is null then 0 else (
      select count(*)::integer from project_checkins c
      where c.project_id = pr.id
        and c.round_start = public.checkin_round_start(
          pr.checkin_from, pr.checkin_every_days, (now() at time zone 'Asia/Tokyo')::date)
    ) end,
    pr.title
  from pods
  left join active_projects pr on pr.pairing_id = pods.id
  left join per_project pp on pp.project_id = pr.id
  order by pods.team_no, pr.deadline nulls last, pr.created_at, pr.id;
$$;

-- 4. TWO PEOPLE START THE PROJECT ---------------------------------------------------

-- Both run as the person who calls them, so every policy, trigger and limit of
-- projects and project_tasks holds as before; they only take turns and save
-- everything at once. p_tasks: [{title, metric, unit, target_amount, due, position}].
create function public.start_project(
  p_pairing uuid,
  p_title text,
  p_deadline date,
  p_every integer,
  p_tasks jsonb,
  p_seen integer
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('start-project:' || p_pairing::text, 0));
  if (select count(*) from public.projects where pairing_id = p_pairing and status = 'active') > coalesce(p_seen, 0) then
    raise exception 'the team has just started a project' using errcode = 'SP030';
  end if;

  insert into public.projects (pairing_id, title, deadline, checkin_every_days, created_by)
  values (p_pairing, btrim(p_title), p_deadline, coalesce(p_every, 4), auth.uid())
  returning id into new_id;

  insert into public.project_tasks (project_id, title, metric, unit, target_amount, due, position)
  select new_id, t.title, t.metric, t.unit, t.target_amount, t.due, coalesce(t.position, 0)
  from jsonb_to_recordset(coalesce(p_tasks, '[]'::jsonb))
    as t(title text, metric text, unit text, target_amount numeric, due date, position integer);

  return new_id;
end;
$$;

create function public.add_first_tasks(p_project uuid, p_tasks jsonb)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('first-tasks:' || p_project::text, 0));
  if exists (select 1 from public.project_tasks where project_id = p_project) then
    return false;
  end if;
  insert into public.project_tasks (project_id, title, metric, unit, target_amount, due, position)
  select p_project, t.title, t.metric, t.unit, t.target_amount, t.due, coalesce(t.position, 0)
  from jsonb_to_recordset(coalesce(p_tasks, '[]'::jsonb))
    as t(title text, metric text, unit text, target_amount numeric, due date, position integer);
  return true;
end;
$$;

revoke execute on function public.start_project(uuid, text, date, integer, jsonb, integer) from public, anon;
revoke execute on function public.add_first_tasks(uuid, jsonb) from public, anon;
grant execute on function public.start_project(uuid, text, date, integer, jsonb, integer) to authenticated;
grant execute on function public.add_first_tasks(uuid, jsonb) to authenticated;

-- 5. SENT ONCE ------------------------------------------------------------------------

-- The same three functions with p_id at the end: the id the new row gets. One
-- that is there already was saved by the call whose answer got lost, and is
-- simply returned.

drop function public.post_class_announcement(uuid, text);
create function public.post_class_announcement(p_class uuid, p_body text, p_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
begin
  if not public.is_class_organizer(p_class) then
    raise exception 'only the class organizer can post' using errcode = '42501';
  end if;
  if exists (select 1 from class_announcements where id = p_id and class_id = p_class) then
    return p_id;
  end if;
  insert into class_announcements (id, class_id, created_by, body)
  values (coalesce(p_id, gen_random_uuid()), p_class, auth.uid(), btrim(p_body))
  returning id into new_id;
  return new_id;
end;
$$;
revoke execute on function public.post_class_announcement(uuid, text, uuid) from public, anon;
grant execute on function public.post_class_announcement(uuid, text, uuid) to authenticated;

drop function public.create_meeting_poll(uuid, text, integer, timestamptz, timestamptz[]);
create function public.create_meeting_poll(
  p_project   uuid,
  p_title     text,
  p_duration  integer,
  p_vote_by   timestamptz,
  p_starts    timestamptz[],
  p_id        uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me      uuid := auth.uid();
  n       integer := coalesce(cardinality(p_starts), 0);
  new_id  uuid;
begin
  if me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if not public.is_project_member(p_project) then
    raise exception 'not a member of this project' using errcode = '42501';
  end if;
  if exists (select 1 from meeting_polls where id = p_id and project_id = p_project and created_by = me) then
    return p_id;
  end if;
  if n < 2 or n > 20
     or (select count(distinct s) from unnest(p_starts) s) <> n
     or exists (select 1 from unnest(p_starts) s where s is null or s <= now() or s > now() + interval '1 year') then
    raise exception 'suggest 2 to 20 different times in the next year' using errcode = 'SP013';
  end if;
  if p_vote_by is not null and (p_vote_by <= now() or p_vote_by > now() + interval '1 year') then
    raise exception 'the answer-by time is in the next year' using errcode = 'SP013';
  end if;

  insert into meeting_polls (id, project_id, created_by, title, duration_minutes, vote_by)
  values (coalesce(p_id, gen_random_uuid()), p_project, me, btrim(p_title), coalesce(p_duration, 30), p_vote_by)
  returning id into new_id;

  insert into meeting_poll_options (poll_id, starts_at)
  select new_id, s from unnest(p_starts) s;

  return new_id;
end;
$$;
revoke execute on function public.create_meeting_poll(uuid, text, integer, timestamptz, timestamptz[], uuid) from public, anon;
grant execute on function public.create_meeting_poll(uuid, text, integer, timestamptz, timestamptz[], uuid) to authenticated;

drop function public.add_class_project(uuid, text, date, integer, jsonb);
create function public.add_class_project(
  p_class uuid, p_title text, p_deadline date, p_every integer, p_tasks jsonb, p_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
  pod    uuid;
begin
  if not public.is_class_organizer(p_class) then
    raise exception 'only the class organizer adds a class project' using errcode = '42501';
  end if;
  -- One organizer at a time, so the limit below can't be passed by two tabs.
  perform 1 from classes where id = p_class for update;
  if exists (select 1 from class_projects where id = p_id and class_id = p_class) then
    return p_id;
  end if;
  if (select count(*) from class_projects where class_id = p_class) >= 10 then
    raise exception 'a class has at most 10 projects' using errcode = 'SP020';
  end if;

  insert into class_projects (id, class_id, title, deadline, checkin_every_days, tasks)
  values (coalesce(p_id, gen_random_uuid()), p_class, btrim(p_title), p_deadline, coalesce(p_every, 4), coalesce(p_tasks, '[]'::jsonb))
  returning id into new_id;

  for pod in
    select p.id from pairings p
    where p.class_id = p_class and p.status = 'active'
      and exists (select 1 from pairing_members pm where pm.pairing_id = p.id)
    order by p.created_at, p.id
  loop
    begin
      perform private.give_class_project(pod, new_id, null);
    exception when others then
      raise warning 'class project %: not given to pod % (%)', new_id, pod, sqlstate;
    end;
  end loop;

  return new_id;
end;
$$;
revoke execute on function public.add_class_project(uuid, text, date, integer, jsonb, uuid) from public, anon;
grant execute on function public.add_class_project(uuid, text, date, integer, jsonb, uuid) to authenticated;

-- 6. THE CALENDAR OF A CLOSED CLASS -----------------------------------------------------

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
    select pr.*, p.class_id, c.closed_at is not null as closed
    from public.pairing_members pm
    join public.pairings p on p.id = pm.pairing_id and p.status = 'active'
    join public.classes c on c.id = p.class_id
    join public.projects pr on pr.pairing_id = p.id and pr.status = 'active'
    where pm.user_id = feed.user_id
  ),
  found as (
    select 'due' as kind, t.id as ref_id, t.title, mp.id as project_id, mp.title as project, mp.class_id,
           t.due as day, null::timestamptz as starts_at, null::integer as minutes
    from my_projects mp
    join public.project_tasks t on t.project_id = mp.id
    where t.owner_id = feed.user_id and t.status <> 'done' and t.due >= today - 30 and not mp.closed
    union all
    select 'meeting', m.id, m.title, mp.id, mp.title, mp.class_id,
           (o.starts_at at time zone 'Asia/Tokyo')::date, o.starts_at, m.duration_minutes
    from my_projects mp
    join public.meeting_polls m on m.project_id = mp.id and m.status = 'confirmed'
    join public.meeting_poll_options o on o.id = m.chosen_option_id
    where (o.starts_at at time zone 'Asia/Tokyo')::date >= today - 30
    union all
    select 'checkin', mp.id, null, mp.id, mp.title, mp.class_id,
           r.first_day + mp.checkin_every_days - 1, null, null
    from my_projects mp
    -- This round and the ones that end within 60 days (a round is at least a day).
    cross join lateral (
      select public.checkin_round_start(mp.checkin_from, mp.checkin_every_days, today)
             + k * mp.checkin_every_days as first_day
      from generate_series(0, 60) k
    ) r
    where not mp.closed
      and r.first_day + mp.checkin_every_days - 1 <= least(coalesce(mp.deadline, today + 60), today + 60)
      and not exists (
        select 1 from public.project_checkins c
        where c.project_id = mp.id and c.user_id = feed.user_id and c.round_start = r.first_day
      )
  ),
  kept as (
    select * from found order by day, starts_at nulls first, kind, ref_id limit 200
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', k.kind, 'id', k.ref_id, 'title', k.title, 'project_id', k.project_id, 'project', k.project,
           'class_id', k.class_id, 'day', k.day, 'starts_at', k.starts_at, 'minutes', k.minutes
         ) order by k.day, k.starts_at nulls first, k.kind, k.ref_id), '[]'::jsonb)
    into events
  from kept k;

  return jsonb_build_object('locale', feed.locale, 'events', events);
end;
$$;
