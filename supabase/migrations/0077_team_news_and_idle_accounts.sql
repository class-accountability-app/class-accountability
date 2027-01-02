-- =============================================================================
-- 0077_team_news_and_idle_accounts.sql — what a team should hear about, one
-- reminder a morning, a team limit that holds, and accounts nobody uses (the
-- author's go-ahead of 2027-01-02)
-- =============================================================================
--
-- 1. THE TEAM'S SIZE. accept_pod_invitation() (0003) never counted: only the
--    app did, so two requests accepted at the same moment made a team of 5
--    where 4 were allowed. It now locks the team and counts, as
--    join_pod_by_code() and place_student() do (SP014).
--
-- 2. TAKING BACK an invitation or a request: whoever sent it may delete it
--    while nobody has answered.
--
-- 3. GIVEN TO YOU. project_tasks gets given_by and given_at: who gave the task
--    to its owner, and when. Null when people took it themselves. The trigger
--    sets them, so nobody can write a name that isn't theirs. Push 'task_given'
--    to the new owner. It is only queued: the job that runs every 15 minutes
--    sends it, so several tasks arrive as one push, and a task taken back at
--    once tells nobody.
--
-- 4. 「困っています」 (0047) gets a push to the teammates, 'task_stuck': that
--    somebody asks for help, never the note or the task. Once per task and day.
--
-- 5. ANOTHER TIME FOR A FIXED MEETING: change_meeting_time(), one of the poll's
--    times or a new one. The answers stay. Everyone else hears about it
--    ('meeting_moved'). 10 changes a day per person (SP025).
--
-- 6. ONE REMINDER A MORNING. Four jobs between 9:00 and 9:25 each sent their
--    own pushes: 11 to one student on a Monday with two projects. One job now
--    queues them together, and the Edge Function makes one push of them per
--    person. A task that waits for somebody else's unfinished task (0038) no
--    longer counts as stalled: its owner can't go on.
--
-- 7. MILESTONES COUNT TEAMS. class_milestone_status() counted one per project,
--    so a class of 9 teams read 「0/10チーム」. A team has reached a milestone
--    when the project that is furthest along has.
--
-- 8. ACCOUNTS NOBODY USES. The privacy policy has promised since the start that
--    an account without a login for a year is deleted; nothing did it. A daily
--    job now does, counting from the last day the app was open
--    (member_presence, 0035), because a login can last longer than a year. A
--    teacher whose open class has students stays, as with deleting it oneself
--    (SP004). delete_my_account() and the job share one function.
--
-- Deploy the send-nudge-push function that knows the new kinds BEFORE this
-- migration, and apply this BEFORE the app that reads given_by is merged.
-- Test: supabase/tests/rls_team_news.sql.
-- =============================================================================

-- 1. THE TEAM'S SIZE ------------------------------------------------------------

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

  -- Two people let in at once: the second waits here and then counts both.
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

-- 2. TAKING BACK ----------------------------------------------------------------

create policy "take back what I sent" on public.pod_invitations
  for delete to authenticated
  using (status = 'pending' and inviter_id = (select auth.uid()));

-- 3. GIVEN TO YOU ---------------------------------------------------------------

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
    -- Only an account that goes away clears the name (the foreign key does it).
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

-- 4. TWO PUSHES ABOUT TASKS -----------------------------------------------------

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
  -- A push must never stop a task from changing hands.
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

-- 5. ANOTHER TIME FOR A FIXED MEETING -------------------------------------------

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

-- As in 0076, plus the meeting that moved. Its ref_key also carries when that
-- was decided: back to an earlier time is news again.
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
  -- A push must never stop a meeting from being fixed, moved or called off.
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

-- 6. ONE REMINDER A MORNING -----------------------------------------------------

-- As in 0076, but not for a task that waits for somebody else's.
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

-- Queued in one transaction, so the Edge Function sees all of a person's or none.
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

-- 7. MILESTONES COUNT TEAMS -----------------------------------------------------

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

-- 8. ACCOUNTS NOBODY USES -------------------------------------------------------

-- What delete_my_account() did (0016, 0064), for any account. Never callable
-- from outside: the two functions below decide whose.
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
  -- Lock the classes they organize first, so nobody can join one (the new
  -- membership's FK check needs KEY SHARE) between the check and the delete.
  perform 1
  from public.classes c
  join public.class_memberships mine on mine.class_id = c.id
  where mine.user_id = p_user and mine.role = 'organizer'
  for update of c;

  -- 0064: only a class that is still open keeps its organizer here.
  if exists (
    select 1
    from public.class_memberships mine
    join public.classes c on c.id = mine.class_id and c.closed_at is null
    join public.class_memberships s on s.class_id = mine.class_id and s.role = 'student'
    where mine.user_id = p_user and mine.role = 'organizer'
  ) then
    raise exception 'organizer of an open class with students' using errcode = 'SP004';
  end if;

  -- Their classes without students: nobody could manage them afterwards, so they
  -- go too. 0064: a closed class with students stays with them.
  delete from public.classes c
  using public.class_memberships mine
  where mine.class_id = c.id and mine.user_id = p_user and mine.role = 'organizer'
    and not exists (select 1 from public.class_memberships s where s.class_id = c.id and s.role = 'student');

  select coalesce(array_agg(class_id), '{}') into my_classes
  from public.class_memberships where user_id = p_user and role = 'student';

  select coalesce(array_agg(pairing_id), '{}') into my_pods
  from public.pairing_members where user_id = p_user;

  perform 1 from public.pairings where id = any (my_pods) order by id for update;

  -- Supabase Auth's login state has no foreign key to auth.users, so it
  -- doesn't cascade; delete the rows explicitly.
  delete from auth.flow_state where user_id = p_user;

  -- Everything that belongs to them cascades from here (profiles and onwards).
  delete from auth.users where id = p_user;

  -- Pods they were the last member of.
  delete from public.pairings p
  where p.id = any (my_pods)
    and not exists (select 1 from public.pairing_members pm where pm.pairing_id = p.id);

  -- 0064: classes without an organizer that they were the last student of.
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

-- Returns how many went. At most 50 a day; one that fails doesn't stop the rest.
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
