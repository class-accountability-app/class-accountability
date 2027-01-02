-- =============================================================================
-- dry78.sql — dry run of 0078 with its tests
-- =============================================================================
-- Paste this whole file into the Supabase dashboard's SQL editor and run it.
-- It is ONE transaction that ends in ROLLBACK: nothing is kept. Success is the
-- final row: result = 'dry run passed: 0078 with 2 tests'. A failure shows
-- 'FAIL: ...' instead.
-- Made from the migration and rls_invitations_dates_rounds and
-- rls_calendar_feeds (without their own begin/rollback, comment lines left out).
-- Regenerate it if any of them changes.
-- =============================================================================
begin;
set local lock_timeout = '10s';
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
alter table public.project_tasks
  add constraint project_tasks_due_year check (due between date '2020-01-01' and date '2099-12-31');
alter table public.projects
  add constraint projects_deadline_year check (deadline between date '2020-01-01' and date '2099-12-31'),
  add constraint projects_start_year check (start_date between date '2020-01-01' and date '2099-12-31');
alter table public.class_projects
  add constraint class_projects_deadline_year check (deadline between date '2020-01-01' and date '2099-12-31');
alter table public.class_milestones
  add constraint class_milestones_due_year check (due between date '2020-01-01' and date '2099-12-31');
alter table public.projects add column checkin_from date;
update public.projects set checkin_from = start_date;
alter table public.projects alter column checkin_from set not null;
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
savepoint one_test;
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
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000078a1","role":"authenticated"}', true);
set local role authenticated;
insert into public.pod_invitations (id, pod_id, class_id, inviter_id, invitee_id, kind) values
  ('00000000-0000-4000-8000-000000078001', '00000000-0000-4000-8000-0000000078f1', '00000000-0000-4000-8000-00000078c1a5',
   '00000000-0000-4000-8000-0000000078a1', '00000000-0000-4000-8000-0000000078d4', 'invite');
do $$
begin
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
  update public.projects set checkin_from = t - 3 where id = p.id;
  select * into p from public.projects where id = p.id;
  if p.checkin_from <> p.start_date then
    raise exception 'FAIL: a member moved the round by hand';
  end if;
  update public.projects set checkin_every_days = 7 where id = p.id;
  select * into p from public.projects where id = p.id;
  if p.checkin_from <> t - 1 or p.start_date <> t - 5 then
    raise exception 'FAIL: after 4 to 7 days the round counts from % (project from %)', p.checkin_from, p.start_date;
  end if;
  begin
    perform public.submit_checkin(p.id, 'again');
    raise exception 'FAIL: who had shared could share again after the rhythm changed';
  exception when sqlstate 'SP008' then null; end;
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
  perform public.update_checkin_note((select id from public.project_checkins where project_id = p.id and user_id = auth.uid()), 'better');
  update public.projects set title = 'P2', checkin_every_days = 1 where id = p.id;
  if (select checkin_from from public.projects where id = p.id) <> t then
    raise exception 'FAIL: a new title moved the round';
  end if;
end;
$$;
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
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000078a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  two jsonb := '[{"title":"One","metric":"status","unit":null,"target_amount":null,"due":null,"position":1},
                 {"title":"Two","metric":"count","unit":"slides","target_amount":10,"due":"2027-03-01","position":2}]';
  new_id uuid;
begin
  begin
    perform public.start_project('00000000-0000-4000-8000-0000000078f1', 'Twice', null, 4, two, 0);
    raise exception 'FAIL: a second project was started by somebody who didn''t see the first';
  exception when sqlstate 'SP030' then null; end;
  new_id := public.start_project('00000000-0000-4000-8000-0000000078f1', 'Another', null, 3, two, 1);
  if (select count(*) from public.project_tasks where project_id = new_id) <> 2
     or (select created_by from public.projects where id = new_id) <> auth.uid() then
    raise exception 'FAIL: the new project lacks its tasks or its name';
  end if;
  begin
    perform public.start_project('00000000-0000-4000-8000-0000000078f1', 'Half', null, 4, '[{"title":"","metric":"status"}]', 2);
    raise exception 'FAIL: a project was saved with a task that can''t be';
  exception when check_violation then null; end;
  if exists (select 1 from public.projects where title = 'Half') then
    raise exception 'FAIL: half a project was saved';
  end if;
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
reset role;
rollback to savepoint one_test;
savepoint one_test;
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
rollback to savepoint one_test;
select 'dry run passed: 0078 with 2 tests' as result;
rollback;
