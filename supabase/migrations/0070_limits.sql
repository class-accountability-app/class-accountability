-- =============================================================================
-- 0070_limits.sql — daily limits, a cap on tasks, and no Google counting for
-- finished projects (the audit of 2026-12-30)
-- =============================================================================
--
-- Until now only 声かけ had a limit (0011). One account could make any number
-- of polls or announcements, and each one sends a push to every teammate or
-- student. It could also fill the database with tasks, entries and classes.
--
-- 1. PER DAY (Tokyo calendar days, SP025):
--      polls            5 per person
--      announcements   10 per class
--      ＋記録 entries  200 per person
--      new classes     10 per teacher
--    The day's count is kept in private.daily_use, one row per person or class
--    and kind, and not counted from the rows themselves: an announcement can be
--    deleted and posted again, and its push has gone out both times. The row is
--    reused every day, so it never grows. Only the count is kept.
-- 2. AT ONCE (SP026): a project holds at most 100 tasks.
-- 3. FINISHED PROJECTS: the 5-minute Google job read their files for good, and
--    record_synced_count() still wrote progress (0033's guard lets service_role
--    through). Now a run skips them and nothing is written to them. The same
--    for a team that has been dissolved.
--
-- The limits are triggers, so every way in meets them. They apply to people:
-- the database's own work (auth.uid() is null) is never limited. Entries that
-- Google or the editor writes aren't ＋記録 and don't count.
--
-- Custom errors: SP025 "today's limit is reached", SP026 "the project has 100
-- tasks". lib/errors.ts maps them.
--
-- Test: supabase/tests/rls_limits.sql.
-- =============================================================================


-- 1. PER DAY ------------------------------------------------------------------------

create table private.daily_use (
  kind      text not null check (kind in ('poll', 'announcement', 'progress', 'class')),
  user_id   uuid references public.profiles(id) on delete cascade,
  class_id  uuid references public.classes(id) on delete cascade,
  day       date not null,
  used      integer not null,
  -- Counted for a person or for a class, never both.
  check (num_nonnulls(user_id, class_id) = 1),
  unique nulls not distinct (user_id, class_id, kind)
);
-- Deleting a class looks its rows up by class.
create index daily_use_class_id_idx on private.daily_use (class_id) where class_id is not null;
alter table private.daily_use enable row level security;
revoke all on private.daily_use from public, anon, authenticated;

-- Takes one from today's allowance, or raises SP025. The upsert locks the row,
-- so two requests at once can't both take the last one. A statement that fails
-- afterwards (a policy, a check) gives its one back with the rollback.
create or replace function private.use_one_today(p_kind text, p_user uuid, p_class uuid, p_max integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Asia/Tokyo')::date;
  n     integer;
begin
  insert into private.daily_use as d (kind, user_id, class_id, day, used)
  values (p_kind, p_user, p_class, today, 1)
  on conflict (user_id, class_id, kind) do update
    set used = case when d.day = excluded.day then d.used + 1 else 1 end,
        day  = excluded.day
  returning used into n;
  if n > p_max then
    raise exception 'today''s limit is reached (%: %)', p_kind, p_max using errcode = 'SP025';
  end if;
end;
$$;
revoke execute on function private.use_one_today(text, uuid, uuid, integer) from public, anon, authenticated;

create or replace function private.limit_polls()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    perform private.use_one_today('poll', auth.uid(), null, 5);
  end if;
  return new;
end;
$$;

create or replace function private.limit_announcements()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    perform private.use_one_today('announcement', null, new.class_id, 10);
  end if;
  return new;
end;
$$;

create or replace function private.limit_classes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    perform private.use_one_today('class', auth.uid(), null, 10);
  end if;
  return new;
end;
$$;

create or replace function private.limit_progress()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  -- A repeated save (0022's client_id) goes on to its unique violation, which
  -- the app reads as "already saved", also when the day is used up.
  if new.client_id is not null and exists (
    select 1 from public.task_progress p
    where p.user_id = auth.uid() and p.client_id = new.client_id
  ) then
    return new;
  end if;
  perform private.use_one_today('progress', auth.uid(), null, 200);
  return new;
end;
$$;

revoke execute on function private.limit_polls() from public, anon, authenticated;
revoke execute on function private.limit_announcements() from public, anon, authenticated;
revoke execute on function private.limit_classes() from public, anon, authenticated;
revoke execute on function private.limit_progress() from public, anon, authenticated;

create trigger meeting_polls_limit
  before insert on public.meeting_polls
  for each row execute function private.limit_polls();
create trigger class_announcements_limit
  before insert on public.class_announcements
  for each row execute function private.limit_announcements();
create trigger classes_limit
  before insert on public.classes
  for each row execute function private.limit_classes();
create trigger task_progress_limit
  before insert on public.task_progress
  for each row when (new.source = 'manual') execute function private.limit_progress();


-- 2. AT MOST 100 TASKS ----------------------------------------------------------------

-- Locks the project, so two adds at once can't both see 99 (as 0043's links).
create or replace function private.limit_project_tasks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  perform 1 from public.projects where id = new.project_id for no key update;
  if (select count(*) from public.project_tasks where project_id = new.project_id) >= 100 then
    raise exception 'a project has at most 100 tasks' using errcode = 'SP026';
  end if;
  return new;
end;
$$;
revoke execute on function private.limit_project_tasks() from public, anon, authenticated;

create trigger project_tasks_limit
  before insert on public.project_tasks
  for each row execute function private.limit_project_tasks();


-- 3. FINISHED PROJECTS AREN'T COUNTED ---------------------------------------------------

-- 0026's, for active projects of active teams only.
create or replace function public.request_google_sync()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  ids uuid[];
  last_at timestamptz;
begin
  if me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;

  select array_agg(distinct pr.id) into ids
    from projects pr
    join pairings pa on pa.id = pr.pairing_id and pa.status = 'active'
    join pairing_members pm on pm.pairing_id = pr.pairing_id and pm.user_id = me
    join project_tasks t on t.project_id = pr.id
    join task_sources s on s.task_id = t.id
   where pr.status = 'active';
  if ids is null then
    return false;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('google-sync:' || me::text, 0));
  select requested_at into last_at from private.google_sync_requests where user_id = me;
  if last_at is not null and last_at > now() - interval '2 minutes' then
    return false;
  end if;
  insert into private.google_sync_requests (user_id, requested_at) values (me, now())
  on conflict (user_id) do update set requested_at = excluded.requested_at;

  perform private.call_signed_function('google_sync_function_url', jsonb_build_object('project_ids', to_jsonb(ids)));
  return true;
end;
$$;

-- 0026's, for active projects of active teams only.
create or replace function public.google_sources_to_sync(p_project_ids uuid[] default null)
returns table (task_id uuid, kind text, file_id text, heading_id text, linked_by uuid)
language sql
security definer
set search_path = public
stable
as $$
  select s.task_id, s.kind, s.file_id, s.heading_id, s.linked_by
  from task_sources s
  join project_tasks t on t.id = s.task_id
  join projects pr on pr.id = t.project_id and pr.status = 'active'
  join pairings pa on pa.id = pr.pairing_id and pa.status = 'active'
  left join private.task_source_sync y on y.task_id = s.task_id
  where s.linked_by is not null
    and (
      (p_project_ids is not null and pr.id = any (p_project_ids))
      or (
        p_project_ids is null
        and (pr.deadline is null or pr.deadline >= (now() at time zone 'Asia/Tokyo')::date)
        and not (
          coalesce(y.last_changed_at, s.linked_at) < now() - interval '24 hours'
          and y.last_checked_at > now() - interval '30 minutes'
        )
      )
    )
  order by y.last_checked_at nulls first
  limit 500;
$$;

-- 0040's, and nothing for a project that is finished: it is history (0033). A
-- run that started just before the team finished ends here. The project's row
-- is read with a lock, so finishing waits for the count or the count sees it.
create or replace function public.record_synced_count(p_task uuid, p_count integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  src   public.task_sources;
  sync  private.task_source_sync;
  owner uuid;
  delta integer;
begin
  if p_count is null or p_count < 0 then
    raise exception 'a count is a whole number, 0 or more' using errcode = '22023';
  end if;

  perform 1
  from projects pr
  join project_tasks t on t.project_id = pr.id
  join pairings pa on pa.id = pr.pairing_id
  where t.id = p_task and pr.status = 'active' and pa.status = 'active'
  for share of pr;
  if not found then
    return null;
  end if;

  select * into src from task_sources where task_id = p_task for update;
  if not found then
    return null;
  end if;

  insert into private.task_source_sync (task_id) values (p_task) on conflict (task_id) do nothing;
  select * into sync from private.task_source_sync where task_id = p_task for update;

  delta := p_count - sync.last_count;
  select t.owner_id into owner from project_tasks t where t.id = p_task;

  if delta <> 0 and owner is not null then
    insert into task_progress (task_id, user_id, progress_value, source)
    values (p_task, owner, delta, private.google_source_for(src.kind));
  end if;

  update private.task_source_sync
     set last_count      = p_count,
         last_checked_at = now(),
         last_changed_at = case when delta <> 0 then now() else last_changed_at end
   where task_id = p_task;

  if src.state <> 'ok' then
    update task_sources set state = 'ok' where task_id = p_task;
  end if;

  return case when owner is null then 0 else delta end;
end;
$$;

-- Grants on the three functions stay as they were (0026, 0023): `create or
-- replace` keeps them.
