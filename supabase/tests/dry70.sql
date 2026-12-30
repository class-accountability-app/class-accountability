-- =============================================================================
-- dry70.sql — dry run of 0070 with its tests
-- =============================================================================
-- Paste this whole file into the Supabase dashboard's SQL editor and run it.
-- It is ONE transaction that ends in ROLLBACK: nothing is kept. Success is the
-- final row: result = 'dry run passed: 0070 with 3 tests'. A failure shows
-- 'FAIL: ...' instead.
-- Made from the migration and rls_limits, rls_google_sync and rls_my_data
-- (without their own begin/rollback, comment lines left out; each is rolled
-- back to a savepoint). Regenerate it if any of those files change.
-- =============================================================================
begin;
set local lock_timeout = '10s';
create table private.daily_use (
  kind      text not null check (kind in ('poll', 'announcement', 'progress', 'class')),
  user_id   uuid references public.profiles(id) on delete cascade,
  class_id  uuid references public.classes(id) on delete cascade,
  day       date not null,
  used      integer not null,
  check (num_nonnulls(user_id, class_id) = 1),
  unique nulls not distinct (user_id, class_id, kind)
);
create index daily_use_class_id_idx on private.daily_use (class_id) where class_id is not null;
alter table private.daily_use enable row level security;
revoke all on private.daily_use from public, anon, authenticated;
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
savepoint one_test;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000070a1', 'rls-test-lia@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000070b2', 'rls-test-lib@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000070e5', 'rls-test-lio@andrew.ac.jp', 'authenticated', 'authenticated');
update public.profiles set can_create_classes = true where id = '00000000-0000-4000-8000-0000000070e5';
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000070c1a5', 'RLS test class L', 'Test', 'test', '00000000-0000-4000-8000-0000000070e5');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000070a1', '00000000-0000-4000-8000-00000070c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000070b2', '00000000-0000-4000-8000-00000070c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000070e5', '00000000-0000-4000-8000-00000070c1a5', 'organizer')
on conflict (user_id, class_id) do nothing;
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000070f1', '00000000-0000-4000-8000-00000070c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000070f1', '00000000-0000-4000-8000-0000000070a1'),
  ('00000000-0000-4000-8000-0000000070f1', '00000000-0000-4000-8000-0000000070b2');
insert into public.projects (id, pairing_id, title) values
  ('00000000-0000-4000-8000-000000700001', '00000000-0000-4000-8000-0000000070f1', 'P'),
  ('00000000-0000-4000-8000-000000700002', '00000000-0000-4000-8000-0000000070f1', 'Q');
insert into public.project_tasks (id, project_id, title, owner_id, metric, unit) values
  ('00000000-0000-4000-8000-000000700101', '00000000-0000-4000-8000-000000700001', 'slides', '00000000-0000-4000-8000-0000000070a1', 'count', '枚'),
  ('00000000-0000-4000-8000-000000700102', '00000000-0000-4000-8000-000000700001', 'linked', '00000000-0000-4000-8000-0000000070a1', 'count', '枚'),
  ('00000000-0000-4000-8000-000000700103', '00000000-0000-4000-8000-000000700002', 'linked, in Q', '00000000-0000-4000-8000-0000000070a1', 'count', '枚');
do $$
begin
  if exists (select 1 from private.daily_use where user_id = '00000000-0000-4000-8000-0000000070e5') then
    raise exception 'FAIL: rows made by the database itself must not be counted';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'private.daily_use'::regclass) then
    raise exception 'FAIL: private.daily_use needs RLS';
  end if;
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000070a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  p constant uuid := '00000000-0000-4000-8000-000000700001';
  t constant uuid := '00000000-0000-4000-8000-000000700101';
  a constant uuid := '00000000-0000-4000-8000-0000000070a1';
  c constant uuid := '00000000-0000-4000-8000-000000700c01';
  starts timestamptz[] := array[now() + interval '1 day', now() + interval '2 days'];
  poll uuid;
begin
  begin
    perform public.create_meeting_poll(p, 'x', 30, null, starts[1:1]);
    raise exception 'FAIL: a poll needs two times';
  exception when sqlstate 'SP013' then null;
  end;
  for i in 1..5 loop
    poll := public.create_meeting_poll(p, 'poll ' || i, 30, null, starts);
    if i = 1 then perform public.cancel_meeting_poll(poll); end if;
  end loop;
  begin
    perform public.create_meeting_poll(p, 'poll 6', 30, null, starts);
    raise exception 'FAIL: a 6th poll in a day must be refused';
  exception when sqlstate 'SP025' then null;
  end;
  insert into public.task_progress (task_id, user_id, progress_value, client_id) values (t, a, 1, c);
  insert into public.task_progress (task_id, user_id, progress_value) select t, a, 1 from generate_series(2, 200);
  begin
    insert into public.task_progress (task_id, user_id, progress_value) values (t, a, 1);
    raise exception 'FAIL: a 201st entry in a day must be refused';
  exception when sqlstate 'SP025' then null;
  end;
  delete from public.task_progress where task_id = t and client_id is null;
  begin
    insert into public.task_progress (task_id, user_id, progress_value) values (t, a, 1);
    raise exception 'FAIL: deleting entries must not reset the day';
  exception when sqlstate 'SP025' then null;
  end;
  begin
    insert into public.task_progress (task_id, user_id, progress_value, client_id) values (t, a, 1, c);
    raise exception 'FAIL: the same client_id must not be saved twice';
  exception when unique_violation then null;
  end;
  insert into public.project_tasks (project_id, title) select p, 'task ' || n from generate_series(3, 100) n;
  begin
    insert into public.project_tasks (project_id, title) values (p, 'task 101');
    raise exception 'FAIL: a 101st task must be refused';
  exception when sqlstate 'SP026' then null;
  end;
  delete from public.project_tasks where project_id = p and title = 'task 100';
  insert into public.project_tasks (project_id, title) values (p, 'task 100 again');
  begin
    perform 1 from private.daily_use;
    raise exception 'FAIL: nobody reads private.daily_use';
  exception when insufficient_privilege then null;
  end;
  begin
    perform private.use_one_today('poll', '00000000-0000-4000-8000-0000000070b2', null, 5);
    raise exception 'FAIL: nobody uses up a teammate''s allowance';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000070b2","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.create_meeting_poll('00000000-0000-4000-8000-000000700001', 'B''s poll', 30, null,
    array[now() + interval '1 day', now() + interval '2 days']);
end $$;
reset role;
update private.daily_use set day = day - 1 where user_id = '00000000-0000-4000-8000-0000000070a1';
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000070a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.create_meeting_poll('00000000-0000-4000-8000-000000700001', 'tomorrow''s poll', 30, null,
    array[now() + interval '1 day', now() + interval '2 days']);
end $$;
reset role;
do $$
begin
  if (select used from private.daily_use where user_id = '00000000-0000-4000-8000-0000000070a1' and kind = 'poll') <> 1 then
    raise exception 'FAIL: a new day should count from 1';
  end if;
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000070e5","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  k constant uuid := '00000000-0000-4000-8000-00000070c1a5';
  posted uuid;
begin
  for i in 1..10 loop
    posted := public.post_class_announcement(k, 'news ' || i);
    perform public.delete_class_announcement(posted);
  end loop;
  begin
    perform public.post_class_announcement(k, 'news 11');
    raise exception 'FAIL: an 11th announcement in a day must be refused';
  exception when sqlstate 'SP025' then null;
  end;
  insert into public.classes (name, university, term, created_by)
  select 'RLS test class L' || n, 'Test', 'test', '00000000-0000-4000-8000-0000000070e5' from generate_series(1, 10) n;
  begin
    insert into public.classes (name, university, term, created_by)
    values ('RLS test class L11', 'Test', 'test', '00000000-0000-4000-8000-0000000070e5');
    raise exception 'FAIL: an 11th class in a day must be refused';
  exception when sqlstate 'SP025' then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '{}', true);
insert into public.task_sources (task_id, kind, file_id, label, linked_by) values
  ('00000000-0000-4000-8000-000000700102', 'slides', 'rls-test-file-0070p', 'Deck P', '00000000-0000-4000-8000-0000000070a1'),
  ('00000000-0000-4000-8000-000000700103', 'slides', 'rls-test-file-0070q', 'Deck Q', '00000000-0000-4000-8000-0000000070a1');
set local role service_role;
do $$
begin
  if public.record_synced_count('00000000-0000-4000-8000-000000700103', 7) is distinct from 7 then
    raise exception 'FAIL: an active project should be counted';
  end if;
end $$;
reset role;
update public.projects set status = 'done', finished_at = now() where id = '00000000-0000-4000-8000-000000700002';
set local role service_role;
do $$
declare
  p constant uuid := '00000000-0000-4000-8000-000000700001';
  q constant uuid := '00000000-0000-4000-8000-000000700002';
begin
  if not exists (select 1 from public.google_sources_to_sync(null) where task_id = '00000000-0000-4000-8000-000000700102')
     or exists (select 1 from public.google_sources_to_sync(null) where task_id = '00000000-0000-4000-8000-000000700103') then
    raise exception 'FAIL: the job should read the active project only';
  end if;
  if exists (select 1 from public.google_sources_to_sync(array[p, q]) where task_id = '00000000-0000-4000-8000-000000700103') then
    raise exception 'FAIL: a request must not read a finished project';
  end if;
  if public.record_synced_count('00000000-0000-4000-8000-000000700103', 777) is not null then
    raise exception 'FAIL: a finished project must not be counted';
  end if;
end $$;
reset role;
do $$
begin
  if (select sum(progress_value) from public.task_progress where task_id = '00000000-0000-4000-8000-000000700103') <> 7 then
    raise exception 'FAIL: a finished project''s total must not change';
  end if;
end $$;
update public.projects set status = 'done', finished_at = now() where id = '00000000-0000-4000-8000-000000700001';
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000070a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if public.request_google_sync() then
    raise exception 'FAIL: a re-count was asked for finished projects';
  end if;
end $$;
reset role;
do $$
begin
  delete from auth.users where id = '00000000-0000-4000-8000-0000000070a1';
  if exists (select 1 from private.daily_use where user_id = '00000000-0000-4000-8000-0000000070a1') then
    raise exception 'FAIL: a deleted account left its counts behind';
  end if;
  delete from public.classes where id = '00000000-0000-4000-8000-00000070c1a5';
  if exists (select 1 from private.daily_use where class_id = '00000000-0000-4000-8000-00000070c1a5') then
    raise exception 'FAIL: a deleted class left its counts behind';
  end if;
end $$;
rollback to savepoint one_test;
savepoint one_test;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000026a1', 'rls-test-ya@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000026b2', 'rls-test-yb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000026c3', 'rls-test-yc@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000026e5', 'rls-test-yo@andrew.ac.jp', 'authenticated', 'authenticated');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000026c1a5', 'RLS test class K', 'Test', 'test',
   '00000000-0000-4000-8000-0000000026e5');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000026a1', '00000000-0000-4000-8000-00000026c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000026b2', '00000000-0000-4000-8000-00000026c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000026c3', '00000000-0000-4000-8000-00000026c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000026e5', '00000000-0000-4000-8000-00000026c1a5', 'organizer');
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000026f1', '00000000-0000-4000-8000-00000026c1a5'),
  ('00000000-0000-4000-8000-0000000026f2', '00000000-0000-4000-8000-00000026c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000026f1', '00000000-0000-4000-8000-0000000026a1'),
  ('00000000-0000-4000-8000-0000000026f1', '00000000-0000-4000-8000-0000000026b2'),
  ('00000000-0000-4000-8000-0000000026f2', '00000000-0000-4000-8000-0000000026c3');
insert into public.projects (id, pairing_id, title, created_by, start_date, deadline) values
  ('00000000-0000-4000-8000-000000260001', '00000000-0000-4000-8000-0000000026f1', 'Group talk',
   '00000000-0000-4000-8000-0000000026a1', (now() at time zone 'Asia/Tokyo')::date, null),
  ('00000000-0000-4000-8000-000000260002', '00000000-0000-4000-8000-0000000026f2', 'Finished group',
   '00000000-0000-4000-8000-0000000026c3', (now() at time zone 'Asia/Tokyo')::date - 20,
   (now() at time zone 'Asia/Tokyo')::date - 2);
insert into public.project_tasks (id, project_id, title, owner_id, metric, target_amount) values
  ('00000000-0000-4000-8000-000000260101', '00000000-0000-4000-8000-000000260001', 'Script',
   '00000000-0000-4000-8000-0000000026a1', 'characters', 2400),
  ('00000000-0000-4000-8000-000000260102', '00000000-0000-4000-8000-000000260002', 'Report',
   '00000000-0000-4000-8000-0000000026c3', 'characters', 1000);
insert into public.task_sources (task_id, kind, file_id, label, linked_by, state) values
  ('00000000-0000-4000-8000-000000260101', 'doc', '1DocFileAbCdEfGhIjKlMnOpQrStUvWx', 'Script',
   '00000000-0000-4000-8000-0000000026a1', 'lost_access'),
  ('00000000-0000-4000-8000-000000260102', 'doc', '1OtherDocAbCdEfGhIjKlMnOpQrStUv', 'Report',
   '00000000-0000-4000-8000-0000000026c3', 'ok');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000026a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.save_my_google_credentials('v1.ivA.ciphertextA', 'sub-a');
  if (select refresh_token_enc from public.get_my_google_credentials()) <> 'v1.ivA.ciphertextA' then
    raise exception 'FAIL: A does not get their own saved connection back';
  end if;
  if not public.has_google_connection() then
    raise exception 'FAIL: has_google_connection is false after saving';
  end if;
  if (select state from public.task_sources where task_id = '00000000-0000-4000-8000-000000260101') <> 'ok' then
    raise exception 'FAIL: reconnecting did not set A''s lost link back to ok';
  end if;
  begin
    perform 1 from private.google_credentials;
    raise exception 'FAIL: A read private.google_credentials';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from private.google_sync_requests;
    raise exception 'FAIL: A read private.google_sync_requests';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.google_sources_to_sync(null);
    raise exception 'FAIL: A called google_sources_to_sync';
  exception when insufficient_privilege then null;
  end;
  begin
    perform private.call_signed_function('google_sync_function_url', '{"all": true}'::jsonb);
    raise exception 'FAIL: A called private.call_signed_function';
  exception when insufficient_privilege then null;
  end;
  if not public.request_google_sync() then
    raise exception 'FAIL: A''s first re-count request was refused';
  end if;
  if public.request_google_sync() then
    raise exception 'FAIL: a second re-count within 2 minutes was accepted';
  end if;
end $$;
reset role;
do $$
begin
  if not exists (select 1 from private.google_sync_requests where user_id = '00000000-0000-4000-8000-0000000026a1') then
    raise exception 'FAIL: the re-count request was not recorded';
  end if;
  update private.google_sync_requests set requested_at = now() - interval '3 minutes'
   where user_id = '00000000-0000-4000-8000-0000000026a1';
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000026a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if not public.request_google_sync() then
    raise exception 'FAIL: a re-count after 2 minutes was refused';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000026b2","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.get_my_google_credentials()) then
    raise exception 'FAIL: B got a connection back (A''s?)';
  end if;
  if public.has_google_connection() then
    raise exception 'FAIL: has_google_connection is true for B';
  end if;
  if not public.request_google_sync() then
    raise exception 'FAIL: a podmate''s re-count request was refused';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000026e5","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if public.request_google_sync() then
    raise exception 'FAIL: an organizer asked for a re-count';
  end if;
end $$;
reset role;
set local role anon;
do $$
begin
  begin perform public.save_my_google_credentials('x', null); raise exception 'FAIL: anon saved credentials';
  exception when insufficient_privilege then null; end;
  begin perform public.get_my_google_credentials(); raise exception 'FAIL: anon called get_my_google_credentials';
  exception when insufficient_privilege then null; end;
  begin perform public.request_google_sync(); raise exception 'FAIL: anon asked for a re-count';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role service_role;
do $$
declare
  p constant uuid := '00000000-0000-4000-8000-000000260001';
  q constant uuid := '00000000-0000-4000-8000-000000260002';
begin
  if (select count(*) from public.google_sources_to_sync(array[p, q])) <> 2 then
    raise exception 'FAIL: a request did not return both projects'' links';
  end if;
  if (select count(*) from public.google_sources_to_sync(null) where task_id = '00000000-0000-4000-8000-000000260102') <> 0 then
    raise exception 'FAIL: the job reads a project past its deadline';
  end if;
  if (select count(*) from public.google_sources_to_sync(null) where task_id = '00000000-0000-4000-8000-000000260101') <> 1 then
    raise exception 'FAIL: the job skipped a live link';
  end if;
end $$;
reset role;
insert into private.task_source_sync (task_id, last_count, last_checked_at, last_changed_at)
values ('00000000-0000-4000-8000-000000260101', 100, now() - interval '10 minutes', now() - interval '2 days');
set local role service_role;
do $$
begin
  if exists (select 1 from public.google_sources_to_sync(null) where task_id = '00000000-0000-4000-8000-000000260101') then
    raise exception 'FAIL: the job did not back off a link unchanged for a day';
  end if;
end $$;
reset role;
update private.task_source_sync set last_checked_at = now() - interval '40 minutes'
 where task_id = '00000000-0000-4000-8000-000000260101';
set local role service_role;
do $$
begin
  if not exists (select 1 from public.google_sources_to_sync(null) where task_id = '00000000-0000-4000-8000-000000260101') then
    raise exception 'FAIL: the job never reads a quiet link again after 30 minutes';
  end if;
  if not exists (select 1 from public.google_sources_to_sync(array['00000000-0000-4000-8000-000000260001'::uuid])
                 where task_id = '00000000-0000-4000-8000-000000260101') then
    raise exception 'FAIL: a request was held back by the job''s back-off';
  end if;
end $$;
reset role;
do $$
begin
  delete from auth.users where id = '00000000-0000-4000-8000-0000000026a1';
  if exists (select 1 from private.google_credentials where user_id = '00000000-0000-4000-8000-0000000026a1')
     or exists (select 1 from private.google_sync_requests where user_id = '00000000-0000-4000-8000-0000000026a1') then
    raise exception 'FAIL: a deleted account left its Google rows behind';
  end if;
end $$;
rollback to savepoint one_test;
savepoint one_test;
do $$
declare
  missing text;
begin
  select string_agg(c.conrelid::regclass || '.' || a.attname, ', ') into missing
  from pg_constraint c
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
  join pg_class r on r.oid = c.conrelid
  join pg_namespace n on n.oid = r.relnamespace
  where c.contype = 'f' and n.nspname in ('public', 'private')
    and c.confrelid in ('public.profiles'::regclass, 'auth.users'::regclass)
    and (n.nspname || '.' || r.relname || '.' || a.attname) <> all (array[
      'public.profiles.id', 'public.class_memberships.user_id', 'public.pairing_members.user_id',
      'public.pod_invitations.inviter_id', 'public.pod_invitations.invitee_id', 'public.projects.created_by',
      'public.project_tasks.owner_id', 'public.task_sources.linked_by', 'public.task_progress.user_id',
      'public.project_checkins.user_id', 'public.task_documents.user_id', 'public.meeting_polls.created_by',
      'public.meeting_poll_votes.user_id', 'public.project_links.added_by', 'public.nudges.from_user_id',
      'public.nudges.to_user_id', 'public.member_presence.user_id', 'public.calendar_feeds.user_id',
      'public.push_subscriptions.user_id', 'public.class_announcements.created_by', 'public.class_plans.organizer_id',
      'private.google_credentials.user_id', 'private.research_excluded_users.user_id',
      'private.organizer_licenses.user_id', 'private.payments.organizer_id',
      'public.classes.created_by', 'public.meeting_notes.updated_by',
      'public.push_events.user_id', 'private.google_sync_requests.user_id',
      'private.daily_use.user_id'
    ]);
  if missing is not null then raise exception 'FAIL: my_data() says nothing about %', missing; end if;
end $$;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000067a1', 'rls-test-da@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000067b2', 'rls-test-db@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000067e5', 'rls-test-do@andrew.ac.jp', 'authenticated', 'authenticated');
update public.profiles set display_name = 'MINE-NAME' where id = '00000000-0000-4000-8000-0000000067a1';
update public.profiles set display_name = 'THEIRS-NAME' where id = '00000000-0000-4000-8000-0000000067b2';
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000067c1a5', 'RLS test class M', 'Test', 'test', '00000000-0000-4000-8000-0000000067e5');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000067a1', '00000000-0000-4000-8000-00000067c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000067b2', '00000000-0000-4000-8000-00000067c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000067e5', '00000000-0000-4000-8000-00000067c1a5', 'organizer')
on conflict (user_id, class_id) do nothing;
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000067f1', '00000000-0000-4000-8000-00000067c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000067f1', '00000000-0000-4000-8000-0000000067a1'),
  ('00000000-0000-4000-8000-0000000067f1', '00000000-0000-4000-8000-0000000067b2');
insert into public.projects (id, pairing_id, title, start_date, deadline, checkin_every_days)
select '00000000-0000-4000-8000-000000670001', '00000000-0000-4000-8000-0000000067f1', 'J', d.today - 2, d.today + 10, 4
from (select (now() at time zone 'Asia/Tokyo')::date as today) d;
insert into public.project_tasks (id, project_id, title, owner_id, metric, unit, status) values
  ('00000000-0000-4000-8000-000000670101', '00000000-0000-4000-8000-000000670001', 'MINE-TASK', '00000000-0000-4000-8000-0000000067a1', 'count', 'p', 'doing'),
  ('00000000-0000-4000-8000-000000670102', '00000000-0000-4000-8000-000000670001', 'THEIRS-TASK', '00000000-0000-4000-8000-0000000067b2', 'count', 'p', 'doing');
insert into public.project_tasks (id, project_id, title, owner_id, metric, input_mode, source) values
  ('00000000-0000-4000-8000-000000670103', '00000000-0000-4000-8000-000000670001', 'MINE-SCRIPT', '00000000-0000-4000-8000-0000000067a1', 'characters', 'document', 'document'),
  ('00000000-0000-4000-8000-000000670104', '00000000-0000-4000-8000-000000670001', 'THEIRS-SCRIPT', '00000000-0000-4000-8000-0000000067b2', 'characters', 'document', 'document');
insert into public.task_documents (task_id, user_id, content, char_count) values
  ('00000000-0000-4000-8000-000000670103', '00000000-0000-4000-8000-0000000067a1', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"MINE-TEXT"}]}]}', 9),
  ('00000000-0000-4000-8000-000000670104', '00000000-0000-4000-8000-0000000067b2', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"THEIRS-TEXT"}]}]}', 11);
insert into public.task_progress (task_id, user_id, progress_value, note, client_id) values
  ('00000000-0000-4000-8000-000000670101', '00000000-0000-4000-8000-0000000067a1', 3, 'MINE-MEMO', gen_random_uuid()),
  ('00000000-0000-4000-8000-000000670102', '00000000-0000-4000-8000-0000000067b2', 4, 'THEIRS-MEMO', gen_random_uuid());
insert into public.project_checkins (project_id, user_id, round_start, note, snapshot)
select '00000000-0000-4000-8000-000000670001', v.who::uuid, (now() at time zone 'Asia/Tokyo')::date - 2, v.note,
       jsonb_build_array(jsonb_build_object('task_id', v.task, 'title', v.title, 'metric', 'count', 'unit', 'p', 'target_amount', null, 'total', 3, 'status', 'doing'))
from (values
  ('00000000-0000-4000-8000-0000000067a1', 'MINE-CHECKIN', '00000000-0000-4000-8000-000000670101', 'MINE-TASK'),
  ('00000000-0000-4000-8000-0000000067b2', 'THEIRS-CHECKIN', '00000000-0000-4000-8000-000000670102', 'THEIRS-TASK')) v(who, note, task, title);
insert into public.project_links (project_id, title, url, added_by) values
  ('00000000-0000-4000-8000-000000670001', 'MINE-LINK', 'https://example.com/a', '00000000-0000-4000-8000-0000000067a1'),
  ('00000000-0000-4000-8000-000000670001', 'THEIRS-LINK', 'https://example.com/b', '00000000-0000-4000-8000-0000000067b2');
insert into public.nudges (from_user_id, to_user_id, pairing_id, type, content) values
  ('00000000-0000-4000-8000-0000000067a1', '00000000-0000-4000-8000-0000000067b2', '00000000-0000-4000-8000-0000000067f1', 'reaction', 'MINE-NUDGE'),
  ('00000000-0000-4000-8000-0000000067b2', '00000000-0000-4000-8000-0000000067a1', '00000000-0000-4000-8000-0000000067f1', 'reaction', 'THEIRS-NUDGE');
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, locale, user_agent) values
  ('00000000-0000-4000-8000-0000000067a1', 'https://fcm.googleapis.com/fcm/send/SECRET-ENDPOINT', repeat('k', 87), repeat('s', 22), 'ja', 'MINE-PHONE');
insert into private.google_credentials (user_id, refresh_token_enc) values
  ('00000000-0000-4000-8000-0000000067a1', 'SECRET-TOKEN');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000067a1","role":"authenticated"}', true);
set local role authenticated;
select public.leave_pod('00000000-0000-4000-8000-0000000067f1');
do $$
declare
  mine jsonb := public.my_data();
  word text;
begin
  foreach word in array array['rls-test-da@andrew.ac.jp', 'MINE-NAME', 'MINE-TEXT', 'MINE-MEMO', 'MINE-CHECKIN',
                              'MINE-LINK', 'MINE-NUDGE', 'MINE-PHONE', 'RLS test class M'] loop
    if position(word in mine::text) = 0 then raise exception 'FAIL: % is missing from my own copy', word; end if;
  end loop;
  if mine::text ~ 'THEIRS' or mine::text ~ 'rls-test-d[bo]' then
    raise exception 'FAIL: a teammate''s data is in my copy';
  end if;
  if mine::text ~ 'SECRET' then raise exception 'FAIL: a key is in the copy'; end if;
  if mine::text ~ '00000000-0000-4000-8000' then raise exception 'FAIL: an id is in the copy'; end if;
  if (mine ->> 'nudges_received')::int <> 1 then raise exception 'FAIL: the nudge A got should be counted'; end if;
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000067b2","role":"authenticated"}', true);
do $$
declare
  theirs text := public.my_data()::text;
begin
  if theirs !~ 'THEIRS-TEXT' or theirs !~ 'THEIRS-TASK' then raise exception 'FAIL: B should get B''s own data'; end if;
  if theirs ~ 'MINE' then raise exception 'FAIL: A''s data is in B''s copy'; end if;
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000067e5","role":"authenticated"}', true);
do $$
declare
  organizers text := public.my_data()::text;
begin
  if organizers !~ '"role": "organizer"' then raise exception 'FAIL: O''s class is missing'; end if;
  if organizers ~ 'MINE|THEIRS' then raise exception 'FAIL: a student''s data is in the teacher''s copy'; end if;
end $$;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
do $$
begin
  perform public.my_data();
  raise exception 'FAIL: anon must not call my_data';
exception when insufficient_privilege then null;
end $$;
reset role;
rollback to savepoint one_test;
select 'dry run passed: 0070 with 3 tests' as result;
rollback;
