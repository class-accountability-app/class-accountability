-- =============================================================================
-- rls_system_health.sql — tests for 0068 (system_health, record_push_results)
-- =============================================================================
-- ONE transaction that ends in ROLLBACK. Success: result = 'all RLS tests passed'.
--
-- Part 1 (who may call what, and what the answer looks like) runs anywhere,
-- the live project included. Part 2 plays through failures by writing into
-- pg_cron's, pg_net's and Vault's tables, so it runs only on the throwaway
-- database (where vault.secrets_stub exists) and is skipped anywhere else.
--
-- Cast of part 2 (all @andrew.ac.jp): O organizer of K; A, B and C students in
-- one team with project P and tasks t1..t6, each linked to a Google file.
-- =============================================================================

begin;

-- =============================================================================
-- 1. WHO MAY CALL WHAT
-- =============================================================================

-- Logged out: the four names with true or false, and nothing else.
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

-- Neither logged out nor signed in may see the numbers or add to them.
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

-- The push function (service_role) adds up within the hour, never below zero,
-- and still can't read the table.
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


-- =============================================================================
-- 2. FAILURES, PLAYED THROUGH (throwaway database only)
-- =============================================================================

-- Scheduled jobs.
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

-- Edge Functions.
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

-- Pushes.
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

-- Google counting. The clock is a fixed day: 2026-12-10 in Tokyo.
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

  -- At night and until 08:30 it is judged by the evening before.
  update private.task_source_sync set last_checked_at = '2026-12-09 23:55+09';
  if not private.google_counting_ok(night) or not private.google_counting_ok(morning) then
    raise exception 'FAIL: counting rests at night';
  end if;
  if private.google_counting_ok(noon) then raise exception 'FAIL: by noon it should have started again'; end if;
  update private.task_source_sync set last_checked_at = '2026-12-09 21:00+09';
  if private.google_counting_ok(night) then raise exception 'FAIL: an evening failure must not look fixed at midnight'; end if;

  -- A new link has had no chance yet, and a finished project isn't counted.
  update public.task_sources set linked_at = noon - interval '1 hour';
  if not private.google_counting_ok(noon) then raise exception 'FAIL: a link made an hour ago is not late'; end if;
  update public.task_sources set linked_at = noon - interval '3 days';

  -- Lost access: one person's files are not an outage, most people's are.
  update private.task_source_sync set last_checked_at = noon - interval '5 minutes';
  update public.task_sources set state = 'lost_access' where linked_by in ('00000000-0000-4000-8000-0000000068a1', '00000000-0000-4000-8000-0000000068a2');
  if not private.google_counting_ok(noon) then raise exception 'FAIL: two people losing access is not an outage'; end if;
  update public.task_sources set state = 'lost_access' where task_id <> '00000000-0000-4000-8000-0000000068d6';
  if private.google_counting_ok(noon) then raise exception 'FAIL: most links lost by three people must count as failing'; end if;

  update public.projects set status = 'done', finished_at = now() where id = '00000000-0000-4000-8000-0000000068b1';
  if not private.google_counting_ok(noon) then raise exception 'FAIL: a finished project must not count'; end if;
end $$;

select 'all RLS tests passed' as result;

rollback;
