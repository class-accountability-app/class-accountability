-- =============================================================================
-- 0068_system_health.sql — are the background jobs working?
-- (docs/plans/alerts-plan.md, part 2; the author's go-ahead of 2026-12-25)
-- =============================================================================
--
-- The scheduled jobs, the Edge Functions, Google counting and pushes could
-- all stop without anyone hearing of it. /api/health now asks system_health(),
-- and the check that GitHub runs twice an hour opens an issue (part 1).
--
-- WHO SEES WHAT: system_health() may be called without a login, because the
-- check has none. It returns four names with true or false: never a number, a
-- time, a class, a person or a reason. The checks themselves are in private.
--
--   jobs       the 15-minute job succeeded in the last 45 minutes, no job's
--              latest run failed, and the three Vault secrets the calls need
--              are there (without them the calls silently don't happen)
--   functions  of the latest 10 answers from the Edge Functions in 6 hours,
--              at least half are fine (fewer than 3 answers: nothing to judge)
--   google     some working link was counted in the last 90 minutes, and most
--              links haven't lost access at once. Counting rests from 00:00 to
--              07:00 JST, so until 08:30 this looks at the evening before.
--   push       at least half of the pushes of the last 24 hours went out
--              (fewer than 5: nothing to judge)
--
-- private.push_hourly holds how many sends worked and failed per hour, written
-- by send-nudge-push through record_push_results(), for about a week. No
-- person, device or kind of push. A device that unsubscribed is not a failure.
--
-- The functions take the time as a parameter only so the tests can ask about
-- the night. Test: supabase/tests/rls_system_health.sql.
-- The app and the push function both work before this is applied (they skip
-- what isn't there), so the order of deploying doesn't matter.
-- =============================================================================


-- =============================================================================
-- 1. HOW MANY PUSHES WENT OUT
-- =============================================================================

create table private.push_hourly (
  hour    timestamptz primary key,
  sent    integer not null default 0 check (sent >= 0),
  failed  integer not null default 0 check (failed >= 0)
);
alter table private.push_hourly enable row level security;
revoke all on private.push_hourly from public, anon, authenticated, service_role;

create function public.record_push_results(p_sent integer, p_failed integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.push_hourly as h (hour, sent, failed)
  values (date_trunc('hour', now()), p_sent, p_failed)
  on conflict (hour) do update
     set sent   = h.sent + excluded.sent,
         failed = h.failed + excluded.failed;
  delete from private.push_hourly h where h.hour < now() - interval '8 days';
end;
$$;

revoke execute on function public.record_push_results(integer, integer) from public, anon, authenticated;
grant execute on function public.record_push_results(integer, integer) to service_role;


-- =============================================================================
-- 2. THE FOUR CHECKS (private)
-- =============================================================================

create function private.jobs_ok(p_now timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- The newest runs by their number (the primary key): the log has no index
  -- on time and is never emptied. 500 runs are more than a day.
  with recent as (
    select d.runid, d.status, d.start_time, j.jobid, j.jobname
      from (select r.runid, r.jobid, r.status, r.start_time
              from cron.job_run_details r order by r.runid desc limit 500) d
      join cron.job j on j.jobid = d.jobid and j.active
  ), latest as (
    select distinct on (jobid) status
      from recent
     where status in ('succeeded', 'failed')
     order by jobid, runid desc
  )
  select exists (select 1 from recent
                  where jobname = 'queue-meeting-reminders'
                    and status = 'succeeded'
                    and start_time > p_now - interval '45 minutes')
     and not exists (select 1 from latest where status = 'failed')
     and (select count(distinct s.name) from vault.decrypted_secrets s
           where s.name in ('push_webhook_secret', 'push_function_url', 'google_sync_function_url')
             and coalesce(s.decrypted_secret, '') <> '') = 3;
$$;

create function private.functions_ok(p_now timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with latest as (
    select r.status_code, r.timed_out
      from net._http_response r
     where r.created > p_now - interval '6 hours'
     order by r.created desc
     limit 10
  )
  select count(*) < 3
      or 2 * count(*) filter (where status_code is null or status_code >= 400 or coalesce(timed_out, false)) <= count(*)
    from latest;
$$;

create function private.google_counting_ok(p_now timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with clock as (
    -- Until 08:30 JST: as it stood at midnight, when counting stopped.
    select case when (p_now at time zone 'Asia/Tokyo')::time < time '08:30'
                then date_trunc('day', p_now at time zone 'Asia/Tokyo') at time zone 'Asia/Tokyo'
                else p_now end - interval '90 minutes' as since
  ), live as (
    -- The links the sync is meant to count (0026, 0042).
    select s.state, s.linked_by, s.linked_at, y.last_checked_at
      from public.task_sources s
      join public.project_tasks t on t.id = s.task_id
      join public.projects pr on pr.id = t.project_id and pr.status = 'active'
      join public.pairings p on p.id = pr.pairing_id and p.status = 'active'
      left join private.task_source_sync y on y.task_id = s.task_id
     where s.linked_by is not null
       and (pr.deadline is null or pr.deadline >= (p_now at time zone 'Asia/Tokyo')::date)
  ), working as (
    select l.last_checked_at from live l, clock c where l.state = 'ok' and l.linked_at < c.since
  )
  select (not exists (select 1 from working)
          or exists (select 1 from working w, clock c where w.last_checked_at >= c.since))
     -- One student deleting a file is not an outage: at least 5 links, and
     -- most of them lost, by at least 3 different people.
     and not (select count(*) >= 5
                 and 2 * count(*) filter (where state = 'lost_access') > count(*)
                 and count(distinct linked_by) filter (where state = 'lost_access') >= 3
                from live);
$$;

create function private.pushes_ok(p_now timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(h.sent + h.failed), 0) < 5 or sum(h.failed) <= sum(h.sent)
    from private.push_hourly h
   where h.hour > p_now - interval '24 hours';
$$;

revoke execute on function private.jobs_ok(timestamptz) from public, anon, authenticated;
revoke execute on function private.functions_ok(timestamptz) from public, anon, authenticated;
revoke execute on function private.google_counting_ok(timestamptz) from public, anon, authenticated;
revoke execute on function private.pushes_ok(timestamptz) from public, anon, authenticated;


-- =============================================================================
-- 3. WHAT THE HEALTH PAGE MAY ASK (no login)
-- =============================================================================

create function public.system_health()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'jobs', private.jobs_ok(now()),
    'functions', private.functions_ok(now()),
    'google', private.google_counting_ok(now()),
    'push', private.pushes_ok(now())
  );
$$;

revoke execute on function public.system_health() from public;
grant execute on function public.system_health() to anon, authenticated;


-- =============================================================================
-- VERIFY: supabase/tests/rls_system_health.sql (expect 'all RLS tests passed').
-- On the live project: dry68.sql first (its permission tests and one real
-- answer), then `select public.system_health();` after applying.
-- =============================================================================
