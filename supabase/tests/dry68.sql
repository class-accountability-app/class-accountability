-- =============================================================================
-- dry68.sql — dry run of 0068 with tests
-- =============================================================================
-- Paste this whole file into the Supabase dashboard's SQL editor and run it.
-- It is ONE transaction that ends in ROLLBACK: nothing is kept. Success is the
-- final row: result = 'dry run passed: 0068 with 2 tests. Live answer: {...}'.
-- The live answer is what the health page would say right now. A failure
-- shows 'FAIL: ...' instead.
-- Made from the migration, rls_system_health (whose second part skips itself
-- here) and rls_db_hardening (each without its own begin/rollback, comment
-- lines left out, each rolled back to a savepoint).
-- Regenerate it if any of those files change.
-- =============================================================================
begin;
set local lock_timeout = '10s';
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
create function private.jobs_ok(p_now timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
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
    select case when (p_now at time zone 'Asia/Tokyo')::time < time '08:30'
                then date_trunc('day', p_now at time zone 'Asia/Tokyo') at time zone 'Asia/Tokyo'
                else p_now end - interval '90 minutes' as since
  ), live as (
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
savepoint t;
set local role anon;
do $$
declare
  answer jsonb := public.system_health();
begin
  if (select array_agg(k order by k) from jsonb_object_keys(answer) k) <> array['functions', 'google', 'jobs', 'push'] then
    raise exception 'FAIL: system_health must answer the four checks only, got %', answer;
  end if;
  if exists (select 1 from jsonb_each(answer) e where jsonb_typeof(e.value) <> 'boolean') then
    raise exception 'FAIL: system_health must answer true or false only, got %', answer;
  end if;
end $$;
do $$
begin
  begin
    perform public.record_push_results(1, 0);
    raise exception 'FAIL: anon must not record push results';
  exception when insufficient_privilege then null;
  end;
  begin
    perform private.jobs_ok(now());
    raise exception 'FAIL: anon must not run a private check';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from private.push_hourly;
    raise exception 'FAIL: anon must not read push_hourly';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000068a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.system_health();
  begin
    perform public.record_push_results(1, 0);
    raise exception 'FAIL: a student must not record push results';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from private.push_hourly;
    raise exception 'FAIL: a student must not read push_hourly';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$
declare
  fn text;
  r text;
begin
  foreach fn in array array['jobs_ok', 'functions_ok', 'google_counting_ok', 'pushes_ok'] loop
    foreach r in array array['anon', 'authenticated'] loop
      if has_function_privilege(r, 'private.' || fn || '(timestamptz)', 'execute') then
        raise exception 'FAIL: % must not run private.%', r, fn;
      end if;
    end loop;
  end loop;
  if not (select relrowsecurity from pg_class where oid = 'private.push_hourly'::regclass) then
    raise exception 'FAIL: push_hourly needs RLS';
  end if;
end $$;
set local role service_role;
do $$
begin
  perform public.record_push_results(2, 1);
  perform public.record_push_results(3, 0);
  begin
    perform public.record_push_results(-1, 0);
    raise exception 'FAIL: a negative count must be refused';
  exception when check_violation then null;
  end;
  begin
    perform 1 from private.push_hourly;
    raise exception 'FAIL: service_role must not read push_hourly';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$
begin
  if not exists (select 1 from private.push_hourly
                  where hour = date_trunc('hour', now()) and sent >= 5 and failed >= 1) then
    raise exception 'FAIL: two results in one hour should add up';
  end if;
end $$;
do $$
declare
  t timestamptz := now();
  every15 bigint;
  daily bigint;
begin
  if to_regclass('vault.secrets_stub') is null then return; end if;
  select jobid into every15 from cron.job where jobname = 'queue-meeting-reminders';
  select jobid into daily from cron.job where jobname = 'queue-stalled-task-pushes';
  if every15 is null or daily is null then
    raise exception 'FAIL: 0068 watches jobs that no longer exist';
  end if;
  if private.jobs_ok(t) then raise exception 'FAIL: no run at all must count as failing'; end if;
  insert into cron.job_run_details (jobid, status, start_time) values (every15, 'succeeded', t - interval '50 minutes');
  if private.jobs_ok(t) then raise exception 'FAIL: 50 minutes without a run must count as failing'; end if;
  insert into cron.job_run_details (jobid, status, start_time) values (every15, 'succeeded', t - interval '10 minutes');
  if not private.jobs_ok(t) then raise exception 'FAIL: a run 10 minutes ago is fine'; end if;
  insert into cron.job_run_details (jobid, status, start_time) values (daily, 'failed', t - interval '5 minutes');
  if private.jobs_ok(t) then raise exception 'FAIL: a daily job whose latest run failed must count'; end if;
  insert into cron.job_run_details (jobid, status, start_time) values (daily, 'succeeded', t - interval '1 minute'), (daily, 'running', t);
  if not private.jobs_ok(t) then raise exception 'FAIL: a later success (and a run in progress) is fine'; end if;
  begin
    delete from vault.secrets_stub where name = 'google_sync_function_url';
    if private.jobs_ok(t) then raise exception 'FAIL: a missing secret must count as failing'; end if;
    raise exception 'undo' using errcode = 'P0099';
  exception when sqlstate 'P0099' then null;
  end;
end $$;
do $$
declare
  t timestamptz := now();
begin
  if to_regclass('vault.secrets_stub') is null then return; end if;
  if not private.functions_ok(t) then raise exception 'FAIL: no answers is nothing to judge'; end if;
  insert into net._http_response (id, status_code, timed_out, created) values
    (1, 500, false, t - interval '40 minutes'), (2, null, true, t - interval '35 minutes');
  if not private.functions_ok(t) then raise exception 'FAIL: two answers are too few to judge'; end if;
  insert into net._http_response (id, status_code, timed_out, created) values (3, 401, false, t - interval '30 minutes');
  if private.functions_ok(t) then raise exception 'FAIL: an error, a timeout and a refusal must count as failing'; end if;
  if not private.functions_ok(t + interval '6 hours') then raise exception 'FAIL: old answers must not count'; end if;
  insert into net._http_response (id, status_code, timed_out, created)
  select 10 + n, 204, false, t - n * interval '1 minute' from generate_series(1, 5) n;
  if not private.functions_ok(t) then raise exception 'FAIL: mostly good answers are fine'; end if;
end $$;
do $$
declare
  t timestamptz := now();
begin
  if to_regclass('vault.secrets_stub') is null then return; end if;
  update private.push_hourly set sent = 0, failed = 4;
  if not private.pushes_ok(t) then raise exception 'FAIL: four pushes are too few to judge'; end if;
  update private.push_hourly set sent = 2, failed = 4;
  if private.pushes_ok(t) then raise exception 'FAIL: mostly failed pushes must count as failing'; end if;
  if not private.pushes_ok(t + interval '25 hours') then raise exception 'FAIL: yesterday''s pushes must not count'; end if;
  update private.push_hourly set sent = 4, failed = 4;
  if not private.pushes_ok(t) then raise exception 'FAIL: half of them going out is fine'; end if;
end $$;
do $$
declare
  noon    constant timestamptz := '2026-12-10 12:00+09';
  night   constant timestamptz := '2026-12-10 03:00+09';
  morning constant timestamptz := '2026-12-10 08:00+09';
begin
  if to_regclass('vault.secrets_stub') is null then return; end if;
  if not private.google_counting_ok(noon) then raise exception 'FAIL: no links is nothing to judge'; end if;
  insert into auth.users (id, email, aud, role) values
    ('00000000-0000-4000-8000-0000000068e5', 'rls-test-68o@andrew.ac.jp', 'authenticated', 'authenticated'),
    ('00000000-0000-4000-8000-0000000068a1', 'rls-test-68a@andrew.ac.jp', 'authenticated', 'authenticated'),
    ('00000000-0000-4000-8000-0000000068a2', 'rls-test-68b@andrew.ac.jp', 'authenticated', 'authenticated'),
    ('00000000-0000-4000-8000-0000000068a3', 'rls-test-68c@andrew.ac.jp', 'authenticated', 'authenticated');
  insert into public.classes (id, name, university, term, created_by) values
    ('00000000-0000-4000-8000-0000000068c1', 'RLS test class K', 'Test', 'test', '00000000-0000-4000-8000-0000000068e5');
  insert into public.class_memberships (user_id, class_id, role) values
    ('00000000-0000-4000-8000-0000000068e5', '00000000-0000-4000-8000-0000000068c1', 'organizer'),
    ('00000000-0000-4000-8000-0000000068a1', '00000000-0000-4000-8000-0000000068c1', 'student'),
    ('00000000-0000-4000-8000-0000000068a2', '00000000-0000-4000-8000-0000000068c1', 'student'),
    ('00000000-0000-4000-8000-0000000068a3', '00000000-0000-4000-8000-0000000068c1', 'student')
  on conflict (user_id, class_id) do nothing;
  insert into public.pairings (id, class_id) values ('00000000-0000-4000-8000-0000000068f1', '00000000-0000-4000-8000-0000000068c1');
  insert into public.pairing_members (pairing_id, user_id) values
    ('00000000-0000-4000-8000-0000000068f1', '00000000-0000-4000-8000-0000000068a1'), ('00000000-0000-4000-8000-0000000068f1', '00000000-0000-4000-8000-0000000068a2'), ('00000000-0000-4000-8000-0000000068f1', '00000000-0000-4000-8000-0000000068a3');
  insert into public.projects (id, pairing_id, title) values ('00000000-0000-4000-8000-0000000068b1', '00000000-0000-4000-8000-0000000068f1', 'P');
  insert into public.project_tasks (id, project_id, title, owner_id, metric, unit) values
    ('00000000-0000-4000-8000-0000000068d1', '00000000-0000-4000-8000-0000000068b1', 'T1', '00000000-0000-4000-8000-0000000068a1', 'count', 'slides'),
    ('00000000-0000-4000-8000-0000000068d2', '00000000-0000-4000-8000-0000000068b1', 'T2', '00000000-0000-4000-8000-0000000068a2', 'count', 'slides'),
    ('00000000-0000-4000-8000-0000000068d3', '00000000-0000-4000-8000-0000000068b1', 'T3', '00000000-0000-4000-8000-0000000068a3', 'count', 'slides'),
    ('00000000-0000-4000-8000-0000000068d4', '00000000-0000-4000-8000-0000000068b1', 'T4', '00000000-0000-4000-8000-0000000068a1', 'count', 'slides'),
    ('00000000-0000-4000-8000-0000000068d5', '00000000-0000-4000-8000-0000000068b1', 'T5', '00000000-0000-4000-8000-0000000068a2', 'count', 'slides'),
    ('00000000-0000-4000-8000-0000000068d6', '00000000-0000-4000-8000-0000000068b1', 'T6', '00000000-0000-4000-8000-0000000068a3', 'count', 'slides');
  insert into public.task_sources (task_id, kind, file_id, label, linked_by, linked_at, state) values
    ('00000000-0000-4000-8000-0000000068d1', 'slides', 'TestFileId_6801', 'f', '00000000-0000-4000-8000-0000000068a1', noon - interval '3 days', 'ok'),
    ('00000000-0000-4000-8000-0000000068d2', 'slides', 'TestFileId_6802', 'f', '00000000-0000-4000-8000-0000000068a2', noon - interval '3 days', 'ok'),
    ('00000000-0000-4000-8000-0000000068d3', 'slides', 'TestFileId_6803', 'f', '00000000-0000-4000-8000-0000000068a3', noon - interval '3 days', 'ok'),
    ('00000000-0000-4000-8000-0000000068d4', 'slides', 'TestFileId_6804', 'f', '00000000-0000-4000-8000-0000000068a1', noon - interval '3 days', 'ok'),
    ('00000000-0000-4000-8000-0000000068d5', 'slides', 'TestFileId_6805', 'f', '00000000-0000-4000-8000-0000000068a2', noon - interval '3 days', 'ok'),
    ('00000000-0000-4000-8000-0000000068d6', 'slides', 'TestFileId_6806', 'f', '00000000-0000-4000-8000-0000000068a3', noon - interval '3 days', 'ok');
  insert into private.task_source_sync (task_id, last_count, last_checked_at)
  select s.task_id, 1, noon - interval '2 hours' from public.task_sources s
  on conflict (task_id) do update set last_checked_at = excluded.last_checked_at;
  if private.google_counting_ok(noon) then raise exception 'FAIL: nothing counted for 2 hours at noon must count as failing'; end if;
  update private.task_source_sync set last_checked_at = noon - interval '20 minutes' where task_id = '00000000-0000-4000-8000-0000000068d1';
  if not private.google_counting_ok(noon) then raise exception 'FAIL: one link counted 20 minutes ago shows the sync works'; end if;
  update private.task_source_sync set last_checked_at = '2026-12-09 23:55+09';
  if not private.google_counting_ok(night) or not private.google_counting_ok(morning) then
    raise exception 'FAIL: counting rests at night';
  end if;
  if private.google_counting_ok(noon) then raise exception 'FAIL: by noon it should have started again'; end if;
  update private.task_source_sync set last_checked_at = '2026-12-09 21:00+09';
  if private.google_counting_ok(night) then raise exception 'FAIL: an evening failure must not look fixed at midnight'; end if;
  update public.task_sources set linked_at = noon - interval '1 hour';
  if not private.google_counting_ok(noon) then raise exception 'FAIL: a link made an hour ago is not late'; end if;
  update public.task_sources set linked_at = noon - interval '3 days';
  update private.task_source_sync set last_checked_at = noon - interval '5 minutes';
  update public.task_sources set state = 'lost_access' where linked_by in ('00000000-0000-4000-8000-0000000068a1', '00000000-0000-4000-8000-0000000068a2');
  if not private.google_counting_ok(noon) then raise exception 'FAIL: two people losing access is not an outage'; end if;
  update public.task_sources set state = 'lost_access' where task_id <> '00000000-0000-4000-8000-0000000068d6';
  if private.google_counting_ok(noon) then raise exception 'FAIL: most links lost by three people must count as failing'; end if;
  update public.projects set status = 'done', finished_at = now() where id = '00000000-0000-4000-8000-0000000068b1';
  if not private.google_counting_ok(noon) then raise exception 'FAIL: a finished project must not count'; end if;
end $$;
reset role;
rollback to savepoint t;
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
select 'dry run passed: 0068 with 2 tests. Live answer: ' || public.system_health()::text as result;
rollback;
