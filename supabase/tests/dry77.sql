-- =============================================================================
-- dry77.sql — dry run of 0077 with its tests
-- =============================================================================
-- Paste this whole file into the Supabase dashboard's SQL editor and run it.
-- It is ONE transaction that ends in ROLLBACK: nothing is kept. Success is the
-- final row: result = 'dry run passed: 0077 with 4 tests'. A failure shows
-- 'FAIL: ...' instead.
-- Made from the migration and rls_team_news, rls_my_data,
-- rls_leave_pod_delete_account and rls_planning_tools
-- (without their own begin/rollback, comment lines left out). Regenerate it if
-- any of them changes.
-- =============================================================================
begin;
set local lock_timeout = '10s';
create or replace function public.accept_pod_invitation(target_invitation uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  inv record;
  members integer;
begin
  select id, pod_id, class_id, invitee_id, kind, status
  into inv
  from pod_invitations
  where id = target_invitation
  for update;
  if not found then
    raise exception 'invitation not found';
  end if;
  if inv.status <> 'pending' then
    raise exception 'invitation is not pending';
  end if;
  if inv.kind = 'invite' then
    if inv.invitee_id <> auth.uid() then
      raise exception 'not authorized to accept this invitation';
    end if;
  elsif inv.kind = 'request' then
    if not public.is_pod_member(inv.pod_id) then
      raise exception 'not authorized to accept this request';
    end if;
  else
    raise exception 'unknown invitation kind';
  end if;
  perform 1 from pairings where id = inv.pod_id for update;
  select count(*) into members
  from pairing_members where pairing_id = inv.pod_id and user_id <> inv.invitee_id;
  if members >= private.team_size_limit(inv.class_id) then
    raise exception 'this team is full' using errcode = 'SP014';
  end if;
  update pod_invitations set status = 'accepted' where id = target_invitation;
  insert into pairing_members (pairing_id, user_id)
  values (inv.pod_id, inv.invitee_id)
  on conflict do nothing;
end;
$$;
create policy "take back what I sent" on public.pod_invitations
  for delete to authenticated
  using (status = 'pending' and inviter_id = (select auth.uid()));
alter table public.project_tasks
  add column given_by uuid references public.profiles(id) on delete set null,
  add column given_at timestamptz;
create index project_tasks_given_by_idx on public.project_tasks (given_by) where given_by is not null;
create function public.stamp_task_given()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if tg_op = 'UPDATE' and new.owner_id is not distinct from old.owner_id then
    if new.given_by is not null then
      new.given_by := old.given_by;
    end if;
    new.given_at := old.given_at;
    return new;
  end if;
  if new.owner_id is null or me is null or new.owner_id = me then
    new.given_by := null;
    new.given_at := null;
  else
    new.given_by := me;
    new.given_at := now();
  end if;
  return new;
end;
$$;
create trigger project_tasks_stamp_given
  before insert or update on public.project_tasks
  for each row execute function public.stamp_task_given();
alter table public.push_events drop constraint push_events_kind_check;
alter table public.push_events add constraint push_events_kind_check
  check (kind in ('meeting_reminder', 'task_stalled', 'checkin_due', 'poll_vote_due', 'announcement',
                  'weekly_digest', 'team_inactive', 'task_due_soon', 'poll_created',
                  'meeting_fixed', 'meeting_cancelled', 'meeting_moved', 'task_given', 'task_stuck'));
alter table public.push_events drop constraint push_events_ref_check;
alter table public.push_events add constraint push_events_ref_check check (
  (kind in ('meeting_reminder', 'poll_vote_due', 'poll_created', 'meeting_fixed', 'meeting_cancelled', 'meeting_moved') and poll_id is not null and task_id is null and project_id is null and announcement_id is null and class_id is null)
  or (kind in ('task_stalled', 'task_due_soon', 'task_given', 'task_stuck') and task_id is not null and poll_id is null and project_id is null and announcement_id is null and class_id is null)
  or (kind in ('checkin_due', 'weekly_digest') and project_id is not null and poll_id is null and task_id is null and announcement_id is null and class_id is null)
  or (kind = 'announcement' and announcement_id is not null and poll_id is null and task_id is null and project_id is null and class_id is null)
  or (kind = 'team_inactive' and class_id is not null and poll_id is null and task_id is null and project_id is null and announcement_id is null)
);
create function private.queue_task_given()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.given_by is null or new.status = 'done'
     or (tg_op = 'UPDATE' and new.given_at is not distinct from old.given_at) then
    return null;
  end if;
  insert into public.push_events (user_id, kind, ref_key, task_id)
  select new.owner_id, 'task_given', new.id::text || '@' || new.given_at::text, new.id
  from public.projects p
  where p.id = new.project_id and p.status = 'active'
  on conflict (user_id, kind, ref_key) do nothing;
  return null;
exception when others then
  raise warning 'task_given push not queued (%)', sqlstate;
  return null;
end;
$$;
create function private.queue_task_stuck()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.push_events (user_id, kind, ref_key, task_id)
  select pm.user_id, 'task_stuck', new.id::text || '@' || (now() at time zone 'Asia/Tokyo')::date::text, new.id
  from public.projects p
  join public.pairing_members pm on pm.pairing_id = p.pairing_id
  where p.id = new.project_id
    and p.status = 'active'
    and pm.user_id is distinct from new.owner_id
  on conflict (user_id, kind, ref_key) do nothing;
  perform private.send_push_events();
  return null;
exception when others then
  raise warning 'task_stuck push not queued (%)', sqlstate;
  return null;
end;
$$;
revoke execute on function private.queue_task_given() from public, anon, authenticated;
revoke execute on function private.queue_task_stuck() from public, anon, authenticated;
create trigger project_tasks_given_push
  after insert or update of owner_id on public.project_tasks
  for each row execute function private.queue_task_given();
create trigger project_tasks_stuck_push
  after update of stuck_note on public.project_tasks
  for each row
  when (old.stuck_note is null and new.stuck_note is not null)
  execute function private.queue_task_stuck();
alter table private.daily_use drop constraint daily_use_kind_check;
alter table private.daily_use add constraint daily_use_kind_check
  check (kind in ('poll', 'announcement', 'progress', 'class', 'meeting_move'));
create function public.change_meeting_time(p_poll uuid, p_starts_at timestamptz)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  poll public.meeting_polls;
  new_option uuid;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  select * into poll from meeting_polls where id = p_poll for update;
  if not found or not public.is_project_member(poll.project_id) then
    raise exception 'not a member of this project' using errcode = '42501';
  end if;
  if poll.status <> 'confirmed' then
    raise exception 'this meeting is not fixed' using errcode = 'SP012';
  end if;
  if exists (select 1 from projects p where p.id = poll.project_id and p.status = 'done') then
    raise exception 'this project is finished' using errcode = 'SP016';
  end if;
  if p_starts_at is null or p_starts_at <= now() or p_starts_at > now() + interval '1 year' then
    raise exception 'a time in the next year' using errcode = 'SP013';
  end if;
  select o.id into new_option from meeting_poll_options o where o.poll_id = p_poll and o.starts_at = p_starts_at;
  if new_option = poll.chosen_option_id then
    return;
  end if;
  perform private.use_one_today('meeting_move', auth.uid(), null, 10);
  if new_option is null then
    insert into meeting_poll_options (poll_id, starts_at) values (p_poll, p_starts_at) returning id into new_option;
  end if;
  update meeting_polls
  set chosen_option_id = new_option, decided_at = now(), decided_by = auth.uid()
  where id = p_poll;
end;
$$;
revoke execute on function public.change_meeting_time(uuid, timestamptz) from public, anon;
grant execute on function public.change_meeting_time(uuid, timestamptz) to authenticated;
create or replace function private.queue_meeting_news()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  news text := case
    when new.status = 'confirmed' and old.status = 'confirmed' then 'meeting_moved'
    when new.status = 'confirmed' then 'meeting_fixed'
    when new.status = 'cancelled' and old.status = 'confirmed' then 'meeting_cancelled'
  end;
begin
  if news is null then
    return null;
  end if;
  insert into public.push_events (user_id, kind, ref_key, poll_id)
  select pm.user_id, news,
         new.id::text || '@' || to_char(o.starts_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
           || case when news = 'meeting_moved' then '@' || extract(epoch from new.decided_at)::text else '' end,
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
  raise warning 'meeting push not queued (%)', sqlstate;
  return null;
end;
$$;
drop trigger meeting_polls_news on public.meeting_polls;
create trigger meeting_polls_news
  after update of status, chosen_option_id on public.meeting_polls
  for each row
  when (old.status is distinct from new.status or old.chosen_option_id is distinct from new.chosen_option_id)
  execute function private.queue_meeting_news();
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
      and not exists (
        select 1 from public.task_dependencies d
        join public.project_tasks before on before.id = d.depends_on
        where d.task_id = t.id
          and before.status <> 'done'
          and before.owner_id is distinct from t.owner_id
      )
  ) a
  where a.last_at <= now() - interval '3 days'
  on conflict (user_id, kind, ref_key) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;
create function private.queue_morning_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer := 0;
begin
  n := n + private.queue_task_due_pushes();
  n := n + private.queue_checkin_reminders();
  n := n + private.queue_stalled_tasks();
  if extract(isodow from now() at time zone 'Asia/Tokyo') = 1 then
    n := n + private.queue_weekly_digests();
  end if;
  return n;
end;
$$;
revoke execute on function private.queue_morning_reminders() from public, anon, authenticated;
select cron.unschedule('queue-task-due-pushes');
select cron.unschedule('queue-checkin-reminders');
select cron.unschedule('queue-stalled-task-pushes');
select cron.unschedule('queue-weekly-digests');
select cron.schedule('queue-morning-reminders', '0 0 * * *',
  'select private.queue_morning_reminders(); select private.send_push_events();');
create or replace function public.class_milestone_status(p_class uuid)
returns table (milestone_id uuid, title text, due date, target_percent integer, teams integer, reached integer)
language sql
stable
security definer
set search_path = public
as $$
  with pct as (
    select s.team_no, max(s.percent) as percent
    from public.class_team_summary(p_class) s
    where s.has_project
    group by s.team_no
  )
  select m.id, m.title, m.due, m.target_percent,
         (select count(*)::integer from pct),
         (select count(*)::integer from pct where pct.percent >= m.target_percent)
  from class_milestones m
  where m.class_id = p_class and public.is_class_organizer(p_class)
  order by m.due, m.title;
$$;
create function private.delete_account(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  my_pods uuid[];
  my_classes uuid[];
begin
  perform 1
  from public.classes c
  join public.class_memberships mine on mine.class_id = c.id
  where mine.user_id = p_user and mine.role = 'organizer'
  for update of c;
  if exists (
    select 1
    from public.class_memberships mine
    join public.classes c on c.id = mine.class_id and c.closed_at is null
    join public.class_memberships s on s.class_id = mine.class_id and s.role = 'student'
    where mine.user_id = p_user and mine.role = 'organizer'
  ) then
    raise exception 'organizer of an open class with students' using errcode = 'SP004';
  end if;
  delete from public.classes c
  using public.class_memberships mine
  where mine.class_id = c.id and mine.user_id = p_user and mine.role = 'organizer'
    and not exists (select 1 from public.class_memberships s where s.class_id = c.id and s.role = 'student');
  select coalesce(array_agg(class_id), '{}') into my_classes
  from public.class_memberships where user_id = p_user and role = 'student';
  select coalesce(array_agg(pairing_id), '{}') into my_pods
  from public.pairing_members where user_id = p_user;
  perform 1 from public.pairings where id = any (my_pods) order by id for update;
  delete from auth.flow_state where user_id = p_user;
  delete from auth.users where id = p_user;
  delete from public.pairings p
  where p.id = any (my_pods)
    and not exists (select 1 from public.pairing_members pm where pm.pairing_id = p.id);
  perform 1
  from public.classes c
  where c.id = any (my_classes)
    and not exists (select 1 from public.class_memberships m where m.class_id = c.id and m.role = 'organizer')
  order by c.id for update;
  delete from public.classes c
  where c.id = any (my_classes)
    and not exists (select 1 from public.class_memberships m where m.class_id = c.id);
end;
$$;
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  perform private.delete_account(auth.uid());
end;
$$;
create function private.delete_idle_accounts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  person uuid;
  n integer := 0;
begin
  for person in
    select u.id
    from auth.users u
    left join public.member_presence mp on mp.user_id = u.id
    where greatest(u.created_at, u.last_sign_in_at, mp.last_seen_at) < now() - interval '1 year'
      and not exists (
        select 1
        from public.class_memberships mine
        join public.classes c on c.id = mine.class_id and c.closed_at is null
        join public.class_memberships s on s.class_id = mine.class_id and s.role = 'student'
        where mine.user_id = u.id and mine.role = 'organizer'
      )
    order by u.created_at
    limit 50
  loop
    begin
      perform private.delete_account(person);
      n := n + 1;
    exception when others then
      raise warning 'idle account not deleted (%)', sqlstate;
    end;
  end loop;
  return n;
end;
$$;
revoke execute on function private.delete_account(uuid) from public, anon, authenticated;
revoke execute on function private.delete_idle_accounts() from public, anon, authenticated;
select cron.schedule('delete-idle-accounts', '40 18 * * *', 'select private.delete_idle_accounts();');
savepoint one_test;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000077a1', 'rls-test-tna@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000077b2', 'rls-test-tnb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000077c3', 'rls-test-tnc@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000077d4', 'rls-test-tnd@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000077e5', 'rls-test-tne@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000077f6', 'rls-test-tng@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000007701', 'rls-test-tno@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000007702', 'rls-test-tnx@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000007703', 'rls-test-tny@andrew.ac.jp', 'authenticated', 'authenticated');
insert into public.classes (id, name, university, term, created_by, team_size_limit) values
  ('00000000-0000-4000-8000-00000077c1a5', 'RLS test class K', 'Test', 'test', '00000000-0000-4000-8000-000000007701', 3),
  ('00000000-0000-4000-8000-00000077c1a6', 'RLS test class L', 'Test', 'test', '00000000-0000-4000-8000-000000007702', 3);
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000077a1', '00000000-0000-4000-8000-00000077c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000077b2', '00000000-0000-4000-8000-00000077c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000077c3', '00000000-0000-4000-8000-00000077c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000077d4', '00000000-0000-4000-8000-00000077c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000077e5', '00000000-0000-4000-8000-00000077c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000077f6', '00000000-0000-4000-8000-00000077c1a5', 'student'),
  ('00000000-0000-4000-8000-000000007701', '00000000-0000-4000-8000-00000077c1a5', 'organizer'),
  ('00000000-0000-4000-8000-000000007702', '00000000-0000-4000-8000-00000077c1a6', 'organizer'),
  ('00000000-0000-4000-8000-000000007703', '00000000-0000-4000-8000-00000077c1a6', 'student');
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000077f1', '00000000-0000-4000-8000-00000077c1a5'),
  ('00000000-0000-4000-8000-0000000077f2', '00000000-0000-4000-8000-00000077c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000077f1', '00000000-0000-4000-8000-0000000077a1'),
  ('00000000-0000-4000-8000-0000000077f1', '00000000-0000-4000-8000-0000000077b2'),
  ('00000000-0000-4000-8000-0000000077f2', '00000000-0000-4000-8000-0000000077d4');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077e5","role":"authenticated"}', true);
set local role authenticated;
insert into public.pod_invitations (id, pod_id, class_id, inviter_id, invitee_id, kind) values
  ('00000000-0000-4000-8000-000000770e01', '00000000-0000-4000-8000-0000000077f1', '00000000-0000-4000-8000-00000077c1a5',
   '00000000-0000-4000-8000-0000000077e5', '00000000-0000-4000-8000-0000000077e5', 'request'),
  ('00000000-0000-4000-8000-000000770e02', '00000000-0000-4000-8000-0000000077f2', '00000000-0000-4000-8000-00000077c1a5',
   '00000000-0000-4000-8000-0000000077e5', '00000000-0000-4000-8000-0000000077e5', 'request');
with gone as (delete from public.pod_invitations where id = '00000000-0000-4000-8000-000000770e02' returning 1)
select set_config('test.own_request', (select count(*) from gone)::text, true);
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077f6","role":"authenticated"}', true);
set local role authenticated;
insert into public.pod_invitations (id, pod_id, class_id, inviter_id, invitee_id, kind) values
  ('00000000-0000-4000-8000-000000770f01', '00000000-0000-4000-8000-0000000077f1', '00000000-0000-4000-8000-00000077c1a5',
   '00000000-0000-4000-8000-0000000077f6', '00000000-0000-4000-8000-0000000077f6', 'request');
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077a1","role":"authenticated"}', true);
set local role authenticated;
insert into public.pod_invitations (id, pod_id, class_id, inviter_id, invitee_id, kind) values
  ('00000000-0000-4000-8000-000000770a01', '00000000-0000-4000-8000-0000000077f1', '00000000-0000-4000-8000-00000077c1a5',
   '00000000-0000-4000-8000-0000000077a1', '00000000-0000-4000-8000-0000000077c3', 'invite');
do $$
declare
  n integer;
begin
  if current_setting('test.own_request') <> '1' then
    raise exception 'FAIL: E couldn''t take back the request they sent';
  end if;
  with gone as (delete from public.pod_invitations where id = '00000000-0000-4000-8000-000000770e01' returning 1)
  select count(*) into n from gone;
  if n <> 0 then raise exception 'FAIL: A deleted somebody else''s request'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077b2","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  n integer;
begin
  with gone as (delete from public.pod_invitations where id = '00000000-0000-4000-8000-000000770a01' returning 1)
  select count(*) into n from gone;
  if n <> 0 then raise exception 'FAIL: B took back A''s invitation'; end if;
  perform public.accept_pod_invitation('00000000-0000-4000-8000-000000770e01');
  begin
    perform public.accept_pod_invitation('00000000-0000-4000-8000-000000770f01');
    raise exception 'FAIL: a fourth person got into a team of at most 3';
  exception when sqlstate 'SP014' then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077c3","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.accept_pod_invitation('00000000-0000-4000-8000-000000770a01');
  raise exception 'FAIL: an invitation led into a full team';
exception when sqlstate 'SP014' then null;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  n integer;
begin
  with gone as (delete from public.pod_invitations where id = '00000000-0000-4000-8000-000000770a01' returning 1)
  select count(*) into n from gone;
  if n <> 1 then raise exception 'FAIL: A couldn''t take back their own invitation'; end if;
end $$;
reset role;
do $$
begin
  if (select count(*) from public.pairing_members where pairing_id = '00000000-0000-4000-8000-0000000077f1') <> 3 then
    raise exception 'FAIL: the team doesn''t have 3 members';
  end if;
  if (select status from public.pod_invitations where id = '00000000-0000-4000-8000-000000770f01') <> 'pending' then
    raise exception 'FAIL: a refused request was marked as accepted';
  end if;
end $$;
alter table public.projects disable trigger user;
insert into public.projects (id, pairing_id, title, created_by, start_date, checkin_every_days, created_at) values
  ('00000000-0000-4000-8000-000000770001', '00000000-0000-4000-8000-0000000077f1', 'First',
   '00000000-0000-4000-8000-0000000077a1', (now() at time zone 'Asia/Tokyo')::date - 11, 4, now() - interval '11 days'),
  ('00000000-0000-4000-8000-000000770002', '00000000-0000-4000-8000-0000000077f1', 'Second',
   '00000000-0000-4000-8000-0000000077a1', (now() at time zone 'Asia/Tokyo')::date - 11, 4, now() - interval '11 days');
alter table public.projects enable trigger user;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077a1","role":"authenticated"}', true);
set local role authenticated;
insert into public.project_tasks (id, project_id, title, owner_id, metric, unit, target_amount, given_by, given_at) values
  ('00000000-0000-4000-8000-000000770101', '00000000-0000-4000-8000-000000770001', 'Mine',
   '00000000-0000-4000-8000-0000000077a1', 'count', 'p', 10, '00000000-0000-4000-8000-0000000077b2', now()),
  ('00000000-0000-4000-8000-000000770102', '00000000-0000-4000-8000-000000770001', 'For B',
   '00000000-0000-4000-8000-0000000077b2', 'count', 'p', 10, null, null),
  ('00000000-0000-4000-8000-000000770103', '00000000-0000-4000-8000-000000770001', 'Nobody''s', null, 'count', 'p', 10, null, null);
update public.project_tasks set owner_id = '00000000-0000-4000-8000-0000000077b2', given_by = '00000000-0000-4000-8000-0000000077e5'
where id = '00000000-0000-4000-8000-000000770101';
update public.project_tasks set given_by = '00000000-0000-4000-8000-0000000077e5', given_at = now() - interval '9 days'
where id = '00000000-0000-4000-8000-000000770102';
reset role;
do $$
declare
  a constant uuid := '00000000-0000-4000-8000-0000000077a1';
  b constant uuid := '00000000-0000-4000-8000-0000000077b2';
begin
  if (select count(*) from public.project_tasks where project_id = '00000000-0000-4000-8000-000000770001'
        and owner_id = b and given_by = a and given_at = now()) <> 2 then
    raise exception 'FAIL: the two tasks don''t say that A gave them to B';
  end if;
  if (select string_agg(right(task_id::text, 3), ',' order by task_id) from public.push_events where kind = 'task_given' and user_id = b) is distinct from '101,102' then
    raise exception 'FAIL: B was not told about the two tasks A gave them';
  end if;
  if exists (select 1 from public.push_events where kind = 'task_given' and user_id <> b and task_id::text like '00000000-0000-4000-8000-00000077%') then
    raise exception 'FAIL: somebody else was told';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077a1","role":"authenticated"}', true);
set local role authenticated;
update public.project_tasks set owner_id = '00000000-0000-4000-8000-0000000077a1' where id = '00000000-0000-4000-8000-000000770101';
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077b2","role":"authenticated"}', true);
set local role authenticated;
update public.project_tasks set owner_id = '00000000-0000-4000-8000-0000000077b2' where id = '00000000-0000-4000-8000-000000770103';
update public.project_tasks set stuck_note = 'RLS test secret' where id = '00000000-0000-4000-8000-000000770102';
update public.project_tasks set stuck_note = null where id = '00000000-0000-4000-8000-000000770102';
update public.project_tasks set stuck_note = 'again' where id = '00000000-0000-4000-8000-000000770102';
reset role;
do $$
begin
  if exists (select 1 from public.project_tasks where id in ('00000000-0000-4000-8000-000000770101', '00000000-0000-4000-8000-000000770103')
             and (given_by is not null or given_at is not null)) then
    raise exception 'FAIL: a task somebody took themselves says it was given';
  end if;
  if (select count(*) from public.push_events where kind = 'task_given' and task_id = '00000000-0000-4000-8000-000000770103') <> 0 then
    raise exception 'FAIL: a push about a task B took themselves';
  end if;
  if (select string_agg(right(user_id::text, 2), ',' order by user_id) from public.push_events
      where kind = 'task_stuck' and task_id = '00000000-0000-4000-8000-000000770102') is distinct from 'a1,e5' then
    raise exception 'FAIL: 「困っています」 told %, expected A and E, once', (select string_agg(right(user_id::text, 2), ',' order by user_id) from public.push_events where kind = 'task_stuck');
  end if;
  if exists (select 1 from public.push_events where ref_key like '%secret%') then
    raise exception 'FAIL: the note is in the queue';
  end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  poll uuid;
begin
  poll := public.create_meeting_poll('00000000-0000-4000-8000-000000770001', 'Moves', 30, null,
    array[now() + interval '2 days', now() + interval '3 days']);
  perform set_config('test.poll', poll::text, true);
  begin
    perform public.change_meeting_time(poll, now() + interval '4 days');
    raise exception 'FAIL: a poll that is still open got a time';
  exception when sqlstate 'SP012' then null;
  end;
  perform public.confirm_meeting_poll(poll, (select id from public.meeting_poll_options where poll_id = poll order by starts_at limit 1));
  begin
    perform public.change_meeting_time(poll, now() - interval '1 hour');
    raise exception 'FAIL: a meeting moved into the past';
  exception when sqlstate 'SP013' then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077d4","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.change_meeting_time(current_setting('test.poll')::uuid, now() + interval '4 days');
  raise exception 'FAIL: another team moved the meeting';
exception when insufficient_privilege then null;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077b2","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  poll constant uuid := current_setting('test.poll')::uuid;
begin
  perform public.change_meeting_time(poll, now() + interval '4 days');  -- a new time
  perform public.change_meeting_time(poll, now() + interval '4 days');  -- the same one: nothing
  if (select count(*) from public.meeting_poll_options where poll_id = poll) <> 3 then
    raise exception 'FAIL: expected the two times and the new one';
  end if;
  perform public.change_meeting_time(poll, now() + interval '2 days');  -- back to the first
  if (select o.starts_at from public.meeting_polls p join public.meeting_poll_options o on o.id = p.chosen_option_id where p.id = poll)
     <> now() + interval '2 days' then
    raise exception 'FAIL: the meeting is not at the time it was moved to';
  end if;
  for i in 1..8 loop
    perform public.change_meeting_time(poll, now() + interval '5 days' + i * interval '1 hour');
  end loop;
  begin
    perform public.change_meeting_time(poll, now() + interval '9 days');
    raise exception 'FAIL: an eleventh change on one day';
  exception when sqlstate 'SP025' then null;
  end;
end $$;
reset role;
do $$
declare
  poll constant uuid := current_setting('test.poll')::uuid;
begin
  if (select string_agg(distinct right(user_id::text, 2), ',') from public.push_events where kind = 'meeting_moved' and poll_id = poll) <> 'a1,e5' then
    raise exception 'FAIL: the wrong people heard that the meeting moved';
  end if;
  if (select count(*) from public.push_events where kind = 'meeting_moved' and poll_id = poll and user_id::text like '%a1') <> 10 then
    raise exception 'FAIL: a change was not told (back to an earlier time is news too)';
  end if;
  if exists (select 1 from public.push_events where kind = 'meeting_moved' and poll_id = poll
             and not (split_part(ref_key, '@', 2)::timestamptz > now())) then
    raise exception 'FAIL: the push doesn''t carry the new time';
  end if;
end $$;
select set_config('request.jwt.claims', '', true);
update public.project_tasks set created_at = now() - interval '4 days' where project_id = '00000000-0000-4000-8000-000000770001';
insert into public.task_dependencies (task_id, depends_on) values
  ('00000000-0000-4000-8000-000000770102', '00000000-0000-4000-8000-000000770101'),
  ('00000000-0000-4000-8000-000000770103', '00000000-0000-4000-8000-000000770102');
do $$
declare
  b constant uuid := '00000000-0000-4000-8000-0000000077b2';
begin
  perform private.queue_morning_reminders();
  if (select string_agg(right(task_id::text, 3), ',' order by task_id) from public.push_events where kind = 'task_stalled' and user_id = b) is distinct from '103' then
    raise exception 'FAIL: stalled for B: %, expected only 103', (select string_agg(right(task_id::text, 3), ',' order by task_id) from public.push_events where kind = 'task_stalled' and user_id = b);
  end if;
  if (select count(*) from public.push_events where kind = 'checkin_due' and user_id = b) <> 2 then
    raise exception 'FAIL: no check-in reminder for each of B''s projects';
  end if;
  if (select count(*) from public.push_events where kind = 'weekly_digest' and user_id = b)
     <> (case when extract(isodow from now() at time zone 'Asia/Tokyo') = 1 then 2 else 0 end) then
    raise exception 'FAIL: the weekly reminder is for Mondays';
  end if;
  update public.project_tasks set status = 'done' where id = '00000000-0000-4000-8000-000000770101';
  perform private.queue_morning_reminders();
  if (select count(*) from public.push_events where kind = 'task_stalled' and user_id = b) <> 2 then
    raise exception 'FAIL: what B waited for is done, and B isn''t reminded';
  end if;
end $$;
do $$
begin
  if exists (select 1 from cron.job where jobname in ('queue-stalled-task-pushes', 'queue-checkin-reminders', 'queue-weekly-digests', 'queue-task-due-pushes')) then
    raise exception 'FAIL: one of the four old morning jobs still runs';
  end if;
  if (select count(*) from cron.job where (jobname, schedule) in (('queue-morning-reminders', '0 0 * * *'), ('delete-idle-accounts', '40 18 * * *'))) <> 2 then
    raise exception 'FAIL: the morning job or the one for idle accounts is missing';
  end if;
end $$;
insert into public.class_milestones (class_id, title, due, target_percent) values
  ('00000000-0000-4000-8000-00000077c1a5', 'Draft', (now() at time zone 'Asia/Tokyo')::date + 7, 30);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000007701","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  m record;
begin
  select * into m from public.class_milestone_status('00000000-0000-4000-8000-00000077c1a5');
  if m.teams <> 1 or m.reached <> 1 then
    raise exception 'FAIL: % of % teams reached it, expected 1 of 1', m.reached, m.teams;
  end if;
end $$;
reset role;
update auth.users set created_at = now() - interval '2 years', last_sign_in_at = now() - interval '2 years' where email like 'rls-test-tn_@andrew.ac.jp';
update auth.users set last_sign_in_at = now() - interval '1 month' where email in ('rls-test-tnc@andrew.ac.jp', 'rls-test-tny@andrew.ac.jp');
insert into public.member_presence (user_id, last_seen_at) values
  ('00000000-0000-4000-8000-0000000077b2', now() - interval '1 month'),
  ('00000000-0000-4000-8000-0000000077a1', now() - interval '366 days')
on conflict (user_id) do update set last_seen_at = excluded.last_seen_at;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000077b2","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    perform private.delete_account('00000000-0000-4000-8000-0000000077a1');
    raise exception 'FAIL: a student deleted somebody''s account';
  exception when insufficient_privilege then null;
  end;
  begin
    perform private.delete_idle_accounts();
    raise exception 'FAIL: a student ran the job for idle accounts';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
do $$
declare
  left_over text;
begin
  perform private.delete_idle_accounts();
  select string_agg(substr(email, 12, 1), ',' order by email) into left_over from auth.users where email like 'rls-test-tn_@andrew.ac.jp';
  if left_over <> 'b,c,o,x,y' then
    raise exception 'FAIL: left after a year: %, expected b,c,o,x,y', left_over;
  end if;
  if not exists (select 1 from public.pairings where id = '00000000-0000-4000-8000-0000000077f1')
     or exists (select 1 from public.pairings where id = '00000000-0000-4000-8000-0000000077f2') then
    raise exception 'FAIL: the wrong team went with the accounts';
  end if;
  if not exists (select 1 from public.project_tasks where id = '00000000-0000-4000-8000-000000770102' and given_by is null
                 and owner_id = '00000000-0000-4000-8000-0000000077b2') then
    raise exception 'FAIL: B''s task didn''t survive the account of the person who gave it';
  end if;
end $$;
reset role;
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
      'public.classes.created_by', 'public.meeting_notes.updated_by', 'public.meeting_polls.decided_by',
      'public.project_tasks.given_by', 'public.push_events.user_id', 'private.google_sync_requests.user_id',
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
reset role;
rollback to savepoint one_test;
savepoint one_test;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000003a1', 'rls-test-leave-a@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000003b2', 'rls-test-leave-b@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000003c3', 'rls-test-leave-c@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000003d4', 'rls-test-leave-d@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000003e5', 'rls-test-leave-e@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000003f6', 'rls-test-leave-o@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000000307', 'rls-test-leave-o2@andrew.ac.jp', 'authenticated', 'authenticated');
insert into public.classes (id, name, university, term) values
  ('00000000-0000-4000-8000-00000000c301', 'RLS test class K', 'Test', 'test'),
  ('00000000-0000-4000-8000-00000000c302', 'RLS test class K2', 'Test', 'test'),
  ('00000000-0000-4000-8000-00000000c303', 'RLS test class K3', 'Test', 'test'),
  ('00000000-0000-4000-8000-00000000c304', 'RLS test class K4', 'Test', 'test');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000003a1', '00000000-0000-4000-8000-00000000c301', 'student'),
  ('00000000-0000-4000-8000-0000000003b2', '00000000-0000-4000-8000-00000000c301', 'student'),
  ('00000000-0000-4000-8000-0000000003c3', '00000000-0000-4000-8000-00000000c301', 'student'),
  ('00000000-0000-4000-8000-0000000003d4', '00000000-0000-4000-8000-00000000c301', 'student'),
  ('00000000-0000-4000-8000-0000000003e5', '00000000-0000-4000-8000-00000000c301', 'student'),
  ('00000000-0000-4000-8000-0000000003b2', '00000000-0000-4000-8000-00000000c302', 'student'),
  ('00000000-0000-4000-8000-0000000003f6', '00000000-0000-4000-8000-00000000c303', 'organizer'),
  ('00000000-0000-4000-8000-0000000003d4', '00000000-0000-4000-8000-00000000c303', 'student'),
  ('00000000-0000-4000-8000-000000000307', '00000000-0000-4000-8000-00000000c304', 'organizer');
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-000000003d01', '00000000-0000-4000-8000-00000000c301');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-000000003d01', '00000000-0000-4000-8000-0000000003a1'),
  ('00000000-0000-4000-8000-000000003d01', '00000000-0000-4000-8000-0000000003b2');
insert into public.pod_invitations (pod_id, class_id, inviter_id, invitee_id, kind) values
  ('00000000-0000-4000-8000-000000003d01', '00000000-0000-4000-8000-00000000c301',
   '00000000-0000-4000-8000-0000000003a1', '00000000-0000-4000-8000-0000000003c3', 'invite'),
  ('00000000-0000-4000-8000-000000003d01', '00000000-0000-4000-8000-00000000c301',
   '00000000-0000-4000-8000-0000000003b2', '00000000-0000-4000-8000-0000000003d4', 'invite'),
  ('00000000-0000-4000-8000-000000003d01', '00000000-0000-4000-8000-00000000c301',
   '00000000-0000-4000-8000-0000000003e5', '00000000-0000-4000-8000-0000000003e5', 'request');
insert into public.nudges (from_user_id, to_user_id, pairing_id, type) values
  ('00000000-0000-4000-8000-0000000003a1', '00000000-0000-4000-8000-0000000003b2',
   '00000000-0000-4000-8000-000000003d01', 'reaction'),
  ('00000000-0000-4000-8000-0000000003b2', '00000000-0000-4000-8000-0000000003a1',
   '00000000-0000-4000-8000-000000003d01', 'reaction');
select set_config('request.jwt.claims', '', true);
set local role anon;
do $$
begin
  begin
    perform public.leave_pod('00000000-0000-4000-8000-000000003d01');
    raise exception 'FAIL: anon called leave_pod';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.delete_my_account();
    raise exception 'FAIL: anon called delete_my_account';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000003c3","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    perform public.leave_pod('00000000-0000-4000-8000-000000003d01');
    raise exception 'FAIL: a non-member left P1';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$
begin
  if (select count(*) from public.pairing_members
      where pairing_id = '00000000-0000-4000-8000-000000003d01') <> 2 then
    raise exception 'FAIL: a non-member''s leave_pod changed P1';
  end if;
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000003a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  k constant uuid := '00000000-0000-4000-8000-00000000c301';
  p1 constant uuid := '00000000-0000-4000-8000-000000003d01';
  p2 uuid;
begin
  perform public.leave_pod(p1);
  begin
    perform public.leave_pod(p1);
    raise exception 'FAIL: A left P1 twice';
  exception when insufficient_privilege then null;
  end;
  p2 := public.create_pod(k);
  begin
    perform public.create_pod(k);
    raise exception 'FAIL: A started a second pod in K';
  exception when sqlstate 'SP002' then null;
  end;
  perform public.leave_pod(p2);
  if exists (select 1 from public.pairings where id = p2) then
    raise exception 'FAIL: an empty pod was not removed';
  end if;
end $$;
reset role;
do $$
declare
  p1 constant uuid := '00000000-0000-4000-8000-000000003d01';
  a constant uuid := '00000000-0000-4000-8000-0000000003a1';
  b constant uuid := '00000000-0000-4000-8000-0000000003b2';
begin
  if exists (select 1 from public.pairing_members where pairing_id = p1 and user_id = a) then
    raise exception 'FAIL: A is still in P1';
  end if;
  if not exists (select 1 from public.pairing_members where pairing_id = p1 and user_id = b) then
    raise exception 'FAIL: leave_pod removed someone else''s row';
  end if;
  if exists (select 1 from public.pod_invitations where pod_id = p1 and inviter_id = a) then
    raise exception 'FAIL: A''s pending invite for P1 was not cancelled';
  end if;
  if (select count(*) from public.pod_invitations where pod_id = p1 and status = 'pending') <> 2 then
    raise exception 'FAIL: B''s invite or E''s request was touched when A left';
  end if;
  if (select count(*) from public.nudges where pairing_id = p1) <> 2 then
    raise exception 'FAIL: nudges in a pod that still has members were deleted';
  end if;
  if (select count(*) from public.pairings
      where class_id = '00000000-0000-4000-8000-00000000c301') <> 1 then
    raise exception 'FAIL: expected only P1 left in K';
  end if;
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000003b2","role":"authenticated"}', true);
set local role authenticated;
select public.leave_pod('00000000-0000-4000-8000-000000003d01');
reset role;
do $$
declare
  p1 constant uuid := '00000000-0000-4000-8000-000000003d01';
begin
  if exists (select 1 from public.pairings where id = p1) then
    raise exception 'FAIL: P1 was not removed when empty';
  end if;
  if exists (select 1 from public.pod_invitations where pod_id = p1) then
    raise exception 'FAIL: invitations of a removed pod survived';
  end if;
  if exists (select 1 from public.nudges where pairing_id = p1) then
    raise exception 'FAIL: nudges of a removed pod survived';
  end if;
end $$;
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-000000003d03', '00000000-0000-4000-8000-00000000c301'),
  ('00000000-0000-4000-8000-000000003d04', '00000000-0000-4000-8000-00000000c302');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-000000003d03', '00000000-0000-4000-8000-0000000003b2'),
  ('00000000-0000-4000-8000-000000003d03', '00000000-0000-4000-8000-0000000003c3'),
  ('00000000-0000-4000-8000-000000003d04', '00000000-0000-4000-8000-0000000003b2');
insert into public.projects (id, pairing_id, title, created_by) values
  ('00000000-0000-4000-8000-000000003e00', '00000000-0000-4000-8000-000000003d03', 'Group talk',
   '00000000-0000-4000-8000-0000000003b2');
insert into public.project_tasks (id, project_id, title, owner_id, metric, unit, target_amount, input_mode) values
  ('00000000-0000-4000-8000-000000003e02', '00000000-0000-4000-8000-000000003e00', 'B script',
   '00000000-0000-4000-8000-0000000003b2', 'characters', null, 1000, 'document'),
  ('00000000-0000-4000-8000-000000003e03', '00000000-0000-4000-8000-000000003e00', 'C slides',
   '00000000-0000-4000-8000-0000000003c3', 'count', 'slides', 10, 'manual');
insert into public.task_progress (id, user_id, task_id, progress_value, source) values
  ('00000000-0000-4000-8000-000000003f02', '00000000-0000-4000-8000-0000000003b2',
   '00000000-0000-4000-8000-000000003e02', 120, 'document'),
  ('00000000-0000-4000-8000-000000003f03', '00000000-0000-4000-8000-0000000003c3',
   '00000000-0000-4000-8000-000000003e03', 1, 'manual');
insert into public.task_documents (task_id, user_id, content, char_count) values
  ('00000000-0000-4000-8000-000000003e02', '00000000-0000-4000-8000-0000000003b2',
   '{"type":"doc","content":[]}', 120);
insert into public.task_document_versions (task_id, user_id, content, char_count, reason) values
  ('00000000-0000-4000-8000-000000003e02', '00000000-0000-4000-8000-0000000003b2',
   '{"type":"doc","content":[]}', 120, 'autosave');
insert into public.project_checkins (project_id, user_id, round_start, snapshot, note) values
  ('00000000-0000-4000-8000-000000003e00', '00000000-0000-4000-8000-0000000003b2', current_date, '[]', 'B shares'),
  ('00000000-0000-4000-8000-000000003e00', '00000000-0000-4000-8000-0000000003c3', current_date, '[]', 'C shares');
insert into public.project_links (project_id, title, url, added_by) values
  ('00000000-0000-4000-8000-000000003e00', 'Shared notes', 'https://example.com/notes',
   '00000000-0000-4000-8000-0000000003b2');
insert into public.meeting_polls (id, project_id, title, duration_minutes, created_by) values
  ('00000000-0000-4000-8000-000000003b01', '00000000-0000-4000-8000-000000003e00', 'Rehearsal', 60,
   '00000000-0000-4000-8000-0000000003b2');
insert into public.meeting_poll_options (id, poll_id, starts_at) values
  ('00000000-0000-4000-8000-000000003b02', '00000000-0000-4000-8000-000000003b01', now() + interval '3 days');
insert into public.meeting_poll_votes (option_id, user_id, answer) values
  ('00000000-0000-4000-8000-000000003b02', '00000000-0000-4000-8000-0000000003b2', 'yes'),
  ('00000000-0000-4000-8000-000000003b02', '00000000-0000-4000-8000-0000000003c3', 'maybe');
insert into public.member_presence (user_id, last_seen_at) values
  ('00000000-0000-4000-8000-0000000003b2', now());
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, locale) values
  ('00000000-0000-4000-8000-0000000003b2', 'https://fcm.googleapis.com/fcm/send/rls-test-leave-b',
   'B' || repeat('A', 86), repeat('A', 22), 'ja');
insert into public.calendar_feeds (user_id, token_hash, locale) values
  ('00000000-0000-4000-8000-0000000003b2', encode(sha256('rls-test-leave-b'), 'hex'), 'ja');
insert into private.google_credentials (user_id, refresh_token_enc) values
  ('00000000-0000-4000-8000-0000000003b2', 'ciphertext-b');
insert into public.pod_invitations (pod_id, class_id, inviter_id, invitee_id, kind) values
  ('00000000-0000-4000-8000-000000003d03', '00000000-0000-4000-8000-00000000c301',
   '00000000-0000-4000-8000-0000000003b2', '00000000-0000-4000-8000-0000000003d4', 'invite'),
  ('00000000-0000-4000-8000-000000003d03', '00000000-0000-4000-8000-00000000c301',
   '00000000-0000-4000-8000-0000000003e5', '00000000-0000-4000-8000-0000000003e5', 'request');
insert into auth.flow_state (id, user_id, provider_type, authentication_method) values
  ('00000000-0000-4000-8000-000000003a01', '00000000-0000-4000-8000-0000000003b2', 'email', 'otp'),
  ('00000000-0000-4000-8000-000000003a02', '00000000-0000-4000-8000-0000000003a1', 'email', 'otp');
insert into public.nudges (from_user_id, to_user_id, pairing_id, type) values
  ('00000000-0000-4000-8000-0000000003b2', '00000000-0000-4000-8000-0000000003c3',
   '00000000-0000-4000-8000-000000003d03', 'reaction'),
  ('00000000-0000-4000-8000-0000000003c3', '00000000-0000-4000-8000-0000000003b2',
   '00000000-0000-4000-8000-000000003d03', 'reaction');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000003f6","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    perform public.delete_my_account();
    raise exception 'FAIL: an organizer with students deleted their account';
  exception when sqlstate 'SP004' then null;
  end;
end $$;
reset role;
do $$
begin
  if not exists (select 1 from auth.users where id = '00000000-0000-4000-8000-0000000003f6')
     or not exists (select 1 from public.classes where id = '00000000-0000-4000-8000-00000000c303') then
    raise exception 'FAIL: a refused delete_my_account still deleted something';
  end if;
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000000307","role":"authenticated"}', true);
set local role authenticated;
select public.delete_my_account();
reset role;
do $$
begin
  if exists (select 1 from auth.users where id = '00000000-0000-4000-8000-000000000307') then
    raise exception 'FAIL: O2''s account was not deleted';
  end if;
  if exists (select 1 from public.classes where id = '00000000-0000-4000-8000-00000000c304') then
    raise exception 'FAIL: O2''s class without students was left behind';
  end if;
end $$;
create temp table before_others on commit drop as
select
  (select count(*) from auth.users where email like 'rls-test-leave-%' and email <> 'rls-test-leave-b@andrew.ac.jp') as users,
  (select count(*) from public.project_tasks
     where project_id = '00000000-0000-4000-8000-000000003e00') as tasks,
  (select count(*) from public.task_progress where user_id <> '00000000-0000-4000-8000-0000000003b2'
     and user_id::text like '00000000-0000-4000-8000-0000000003%') as logs,
  (select count(*) from public.class_memberships where user_id <> '00000000-0000-4000-8000-0000000003b2'
     and user_id::text like '00000000-0000-4000-8000-0000000003%') as memberships;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000003b2","role":"authenticated"}', true);
set local role authenticated;
select public.delete_my_account();
reset role;
do $$
declare
  b constant uuid := '00000000-0000-4000-8000-0000000003b2';
  c constant uuid := '00000000-0000-4000-8000-0000000003c3';
  e constant uuid := '00000000-0000-4000-8000-0000000003e5';
  p3 constant uuid := '00000000-0000-4000-8000-000000003d03';
  p4 constant uuid := '00000000-0000-4000-8000-000000003d04';
  left_over int;
  r record;
begin
  for r in
    select att.attrelid::regclass as tbl, att.attname as col
    from pg_attribute att
    join pg_class cl on cl.oid = att.attrelid
    join pg_namespace ns on ns.oid = cl.relnamespace
    where cl.relkind = 'r' and ns.nspname in ('public', 'private')
      and att.atttypid = 'uuid'::regtype and att.attnum > 0 and not att.attisdropped
  loop
    execute format('select count(*) from %s where %I = $1', r.tbl, r.col) into left_over using b;
    if left_over <> 0 then
      raise exception 'FAIL: % row(s) of B survived in %.%', left_over, r.tbl, r.col;
    end if;
  end loop;
  select (select count(*) from auth.users where id = b)
       + (select count(*) from auth.identities where user_id = b)
       + (select count(*) from auth.sessions where user_id = b)
       + (select count(*) from auth.flow_state where user_id = b)
       + (select count(*) from public.profiles where id = b)
       + (select count(*) from public.class_memberships where user_id = b)
       + (select count(*) from public.pairing_members where user_id = b)
       + (select count(*) from public.project_tasks where owner_id = b)
       + (select count(*) from public.task_progress where user_id = b)
       + (select count(*) from public.task_documents where user_id = b)
       + (select count(*) from public.task_document_versions where user_id = b)
       + (select count(*) from public.project_checkins where user_id = b)
       + (select count(*) from public.meeting_poll_votes where user_id = b)
       + (select count(*) from public.member_presence where user_id = b)
       + (select count(*) from public.push_subscriptions where user_id = b)
       + (select count(*) from public.calendar_feeds where user_id = b)
       + (select count(*) from private.google_credentials where user_id = b)
       + (select count(*) from public.nudges where from_user_id = b or to_user_id = b)
       + (select count(*) from public.pod_invitations where inviter_id = b or invitee_id = b)
    into left_over;
  if left_over <> 0 then
    raise exception 'FAIL: % row(s) of B survived delete_my_account', left_over;
  end if;
  if (select count(*) from public.projects
      where id = '00000000-0000-4000-8000-000000003e00' and created_by is null) <> 1
     or (select count(*) from public.project_tasks
         where id = '00000000-0000-4000-8000-000000003e02' and owner_id is null) <> 1
     or (select count(*) from public.meeting_polls
         where id = '00000000-0000-4000-8000-000000003b01' and created_by is null) <> 1
     or (select count(*) from public.project_links
         where project_id = '00000000-0000-4000-8000-000000003e00' and added_by is null) <> 1 then
    raise exception 'FAIL: the team lost its project, task, poll or link, or it still names B';
  end if;
  if (select count(*) from auth.users where email like 'rls-test-leave-%') <> (select users from before_others) then
    raise exception 'FAIL: delete_my_account deleted another user';
  end if;
  if (select count(*) from public.project_tasks where project_id = '00000000-0000-4000-8000-000000003e00')
       <> (select tasks from before_others)
     or (select count(*) from public.task_progress where user_id::text like '00000000-0000-4000-8000-0000000003%')
       <> (select logs from before_others)
     or (select count(*) from public.class_memberships where user_id::text like '00000000-0000-4000-8000-0000000003%')
       <> (select memberships from before_others) then
    raise exception 'FAIL: the team''s tasks, or others'' progress or memberships, changed';
  end if;
  if (select owner_id from public.project_tasks where id = '00000000-0000-4000-8000-000000003e03') is distinct from c
     or not exists (select 1 from public.project_checkins where user_id = c)
     or not exists (select 1 from public.meeting_poll_votes where user_id = c) then
    raise exception 'FAIL: C lost their task, check-in or vote';
  end if;
  if exists (select 1 from auth.flow_state where id = '00000000-0000-4000-8000-000000003a01') then
    raise exception 'FAIL: B''s auth.flow_state row survived (0017)';
  end if;
  if not exists (select 1 from auth.flow_state where id = '00000000-0000-4000-8000-000000003a02') then
    raise exception 'FAIL: delete_my_account deleted another user''s auth.flow_state row';
  end if;
  if not exists (select 1 from public.pairing_members where pairing_id = p3 and user_id = c) then
    raise exception 'FAIL: C lost their pod';
  end if;
  if not exists (select 1 from public.pod_invitations
                 where pod_id = p3 and invitee_id = e and status = 'pending') then
    raise exception 'FAIL: E''s request to P3 was deleted';
  end if;
  if exists (select 1 from public.pairings where id = p4) then
    raise exception 'FAIL: the pod B was alone in was left behind';
  end if;
end $$;
do $$
begin
  if has_function_privilege('anon', 'public.leave_pod(uuid)', 'execute')
     or has_function_privilege('anon', 'public.delete_my_account()', 'execute') then
    raise exception 'FAIL: anon can execute a 0016 function';
  end if;
  if not has_function_privilege('authenticated', 'public.leave_pod(uuid)', 'execute')
     or not has_function_privilege('authenticated', 'public.delete_my_account()', 'execute') then
    raise exception 'FAIL: authenticated can''t execute a 0016 function';
  end if;
end $$;
reset role;
rollback to savepoint one_test;
savepoint one_test;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000038a1', 'rls-test-pla@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000038b2', 'rls-test-plb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000038c3', 'rls-test-plc@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000038e5', 'rls-test-plo@andrew.ac.jp', 'authenticated', 'authenticated');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000038c1a5', 'RLS test class K', 'Test', 'test', '00000000-0000-4000-8000-0000000038e5');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000038a1', '00000000-0000-4000-8000-00000038c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000038b2', '00000000-0000-4000-8000-00000038c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000038c3', '00000000-0000-4000-8000-00000038c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000038e5', '00000000-0000-4000-8000-00000038c1a5', 'organizer');
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000038f1', '00000000-0000-4000-8000-00000038c1a5'),
  ('00000000-0000-4000-8000-0000000038f2', '00000000-0000-4000-8000-00000038c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000038f1', '00000000-0000-4000-8000-0000000038a1'),
  ('00000000-0000-4000-8000-0000000038f1', '00000000-0000-4000-8000-0000000038b2'),
  ('00000000-0000-4000-8000-0000000038f2', '00000000-0000-4000-8000-0000000038c3');
insert into public.projects (id, pairing_id, title, created_at) values
  ('00000000-0000-4000-8000-00000038a0b1', '00000000-0000-4000-8000-0000000038f1', 'P1', now() - interval '10 days'),
  ('00000000-0000-4000-8000-00000038a0b2', '00000000-0000-4000-8000-0000000038f2', 'P2', now());
insert into public.project_tasks (id, project_id, title, owner_id, metric, target_amount) values
  ('00000000-0000-4000-8000-0000000038d1', '00000000-0000-4000-8000-00000038a0b1', 'T1', '00000000-0000-4000-8000-0000000038a1', 'characters', 100),
  ('00000000-0000-4000-8000-0000000038d2', '00000000-0000-4000-8000-00000038a0b1', 'T2', '00000000-0000-4000-8000-0000000038b2', 'status', null),
  ('00000000-0000-4000-8000-0000000038d3', '00000000-0000-4000-8000-00000038a0b1', 'T3', null, 'status', null),
  ('00000000-0000-4000-8000-0000000038d4', '00000000-0000-4000-8000-00000038a0b2', 'T4', '00000000-0000-4000-8000-0000000038c3', 'status', null);
insert into public.meeting_polls (id, project_id, created_by, title, status) values
  ('00000000-0000-4000-8000-0000000038aa', '00000000-0000-4000-8000-00000038a0b1', '00000000-0000-4000-8000-0000000038a1', 'Meeting', 'open');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000038a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  insert into public.task_dependencies (task_id, depends_on) values
    ('00000000-0000-4000-8000-0000000038d2', '00000000-0000-4000-8000-0000000038d1'),
    ('00000000-0000-4000-8000-0000000038d3', '00000000-0000-4000-8000-0000000038d2');
  begin
    insert into public.task_dependencies (task_id, depends_on)
    values ('00000000-0000-4000-8000-0000000038d1', '00000000-0000-4000-8000-0000000038d2');
    raise exception 'FAIL: a two-task loop must be refused';
  exception when sqlstate 'SP018' then null;
  end;
  begin
    insert into public.task_dependencies (task_id, depends_on)
    values ('00000000-0000-4000-8000-0000000038d1', '00000000-0000-4000-8000-0000000038d3');
    raise exception 'FAIL: a three-task loop must be refused';
  exception when sqlstate 'SP018' then null;
  end;
  begin
    insert into public.task_dependencies (task_id, depends_on)
    values ('00000000-0000-4000-8000-0000000038d1', '00000000-0000-4000-8000-0000000038d4');
    raise exception 'FAIL: a task must not wait on another team''s task';
  exception when sqlstate 'SP018' then null;
  end;
  begin
    insert into public.task_dependencies (task_id, depends_on)
    values ('00000000-0000-4000-8000-0000000038d1', '00000000-0000-4000-8000-0000000038d1');
    raise exception 'FAIL: a task must not wait on itself';
  exception when check_violation or sqlstate 'SP018' then null;
  end;
  insert into public.meeting_notes (poll_id, body, updated_by)
  values ('00000000-0000-4000-8000-0000000038aa', '決まったこと', '00000000-0000-4000-8000-0000000038a1');
  begin
    update public.meeting_notes set body = 'x', updated_by = '00000000-0000-4000-8000-0000000038b2'
    where poll_id = '00000000-0000-4000-8000-0000000038aa';
    raise exception 'FAIL: a note must not be saved in a teammate''s name';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.meeting_notes set body = repeat('あ', 2001), updated_by = '00000000-0000-4000-8000-0000000038a1'
    where poll_id = '00000000-0000-4000-8000-0000000038aa';
    raise exception 'FAIL: a note over 2,000 characters must be refused';
  exception when check_violation then null;
  end;
  begin
    perform public.add_class_milestone('00000000-0000-4000-8000-00000038c1a5', 'x', current_date, 10);
    raise exception 'FAIL: a student must not add milestones';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000038b2","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if (select count(*) from public.task_dependencies) <> 2 then
    raise exception 'FAIL: B should read the team''s two dependencies';
  end if;
  update public.meeting_notes set body = '次にやること', updated_by = '00000000-0000-4000-8000-0000000038b2',
    updated_at = '2000-01-01'
  where poll_id = '00000000-0000-4000-8000-0000000038aa';
  if (select body from public.meeting_notes) is distinct from '次にやること' then
    raise exception 'FAIL: B should be able to edit the note';
  end if;
  if (select updated_at from public.meeting_notes) < now() - interval '1 minute' then
    raise exception 'FAIL: updated_at must be the server''s clock';
  end if;
  delete from public.task_dependencies
  where task_id = '00000000-0000-4000-8000-0000000038d3' and depends_on = '00000000-0000-4000-8000-0000000038d2';
  if (select count(*) from public.task_dependencies) <> 1 then
    raise exception 'FAIL: B should be able to remove a dependency';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000038c3","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.task_dependencies) or exists (select 1 from public.meeting_notes) then
    raise exception 'FAIL: another team must not read F1''s order or notes';
  end if;
  begin
    insert into public.task_dependencies (task_id, depends_on)
    values ('00000000-0000-4000-8000-0000000038d3', '00000000-0000-4000-8000-0000000038d1');
    raise exception 'FAIL: another team must not add F1''s dependencies';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.meeting_notes (poll_id, body, updated_by)
    values ('00000000-0000-4000-8000-0000000038aa', 'x', '00000000-0000-4000-8000-0000000038c3');
    raise exception 'FAIL: another team must not write F1''s notes';
  exception when insufficient_privilege or unique_violation then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000038e5","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  r record;
begin
  perform public.add_class_milestone('00000000-0000-4000-8000-00000038c1a5', '構成', (now() at time zone 'Asia/Tokyo')::date + 7, 1);
  select * into r from public.class_milestone_status('00000000-0000-4000-8000-00000038c1a5');
  if r.teams <> 2 or r.reached <> 0 then
    raise exception 'FAIL: 2 teams, none at 1%% yet: %', r;
  end if;
  if exists (select 1 from public.task_dependencies) then
    raise exception 'FAIL: the organizer must not read a team''s task order';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000038a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if (select count(*) from public.class_milestones) <> 1 then
    raise exception 'FAIL: a student should read the class''s milestone';
  end if;
  if exists (select 1 from public.class_milestone_status('00000000-0000-4000-8000-00000038c1a5')) then
    raise exception 'FAIL: a student must not see milestone status';
  end if;
  begin
    perform public.delete_class_milestone((select id from public.class_milestones limit 1));
    raise exception 'FAIL: a student must not delete milestones';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
do $$
declare
  got text;
begin
  perform private.queue_team_inactive_alerts();
  if (select count(*) from public.push_events
      where kind = 'team_inactive' and class_id = '00000000-0000-4000-8000-00000038c1a5'
        and user_id = '00000000-0000-4000-8000-0000000038e5') <> 1 then
    raise exception 'FAIL: the organizer should get one team-inactive alert';
  end if;
  perform private.queue_team_inactive_alerts();
  if (select count(*) from public.push_events
      where kind = 'team_inactive' and class_id = '00000000-0000-4000-8000-00000038c1a5') <> 1 then
    raise exception 'FAIL: the alert must be queued once a day';
  end if;
  perform private.queue_weekly_digests();
  select string_agg(right(user_id::text, 4), ',' order by user_id) into got
  from public.push_events
  where kind = 'weekly_digest'
    and project_id in ('00000000-0000-4000-8000-00000038a0b1', '00000000-0000-4000-8000-00000038a0b2');
  if got is distinct from '38a1,38b2,38c3' then
    raise exception 'FAIL: weekly digest for %, expected 38a1,38b2,38c3', got;
  end if;
  begin
    insert into public.push_events (user_id, kind, ref_key)
    values ('00000000-0000-4000-8000-0000000038e5', 'team_inactive', 'x');
    raise exception 'FAIL: a team-inactive push without a class must be refused';
  exception when check_violation then null;
  end;
  insert into public.task_progress (task_id, user_id, progress_value, source)
  values ('00000000-0000-4000-8000-0000000038d1', '00000000-0000-4000-8000-0000000038a1', 60, 'google_docs');
  if (select status from public.project_tasks where id = '00000000-0000-4000-8000-0000000038d1') = 'done' then
    raise exception 'FAIL: 60/100 is not done yet';
  end if;
  insert into public.task_progress (task_id, user_id, progress_value, source)
  values ('00000000-0000-4000-8000-0000000038d1', '00000000-0000-4000-8000-0000000038a1', 40, 'google_docs');
  if (select status from public.project_tasks where id = '00000000-0000-4000-8000-0000000038d1') <> 'done' then
    raise exception 'FAIL: reaching the goal from Google should mark the task done';
  end if;
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000038a1","role":"authenticated"}', true);
set local role authenticated;
select public.finish_project('00000000-0000-4000-8000-00000038a0b1');
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000038a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    insert into public.task_dependencies (task_id, depends_on)
    values ('00000000-0000-4000-8000-0000000038d3', '00000000-0000-4000-8000-0000000038d1');
    raise exception 'FAIL: a finished project''s order must not change';
  exception when sqlstate 'SP016' then null;
  end;
  begin
    update public.meeting_notes set body = 'late', updated_by = '00000000-0000-4000-8000-0000000038a1'
    where poll_id = '00000000-0000-4000-8000-0000000038aa';
    raise exception 'FAIL: a finished project''s notes must not change';
  exception when sqlstate 'SP016' then null;
  end;
end $$;
reset role;
set local role anon;
do $$
begin
  begin
    perform 1 from public.task_dependencies;
    raise exception 'FAIL: anon must not read task_dependencies';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.meeting_notes;
    raise exception 'FAIL: anon must not read meeting_notes';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.class_milestones;
    raise exception 'FAIL: anon must not read class_milestones';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
reset role;
rollback to savepoint one_test;
select 'dry run passed: 0077 with 4 tests' as result;
rollback;
