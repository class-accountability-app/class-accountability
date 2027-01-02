-- =============================================================================
-- 0075: a text's next owner, a finished project reopened, a move that is told
-- =============================================================================
-- 1. A TASK WRITTEN IN STUDY PODS GETS A NEW OWNER. The text belongs to its
--    writer alone (0030), so when the writer left the team the task was stuck:
--    a teammate could take it (担当する, みんなに割りふる) and write, but nothing
--    was saved, ＋記録 and Google weren't offered, and it couldn't be deleted.
--    Now taking it makes it an ordinary task (input_mode 'manual'): the count
--    stays, the new owner goes on with ＋記録 or a Google file, and the text
--    stays the writer's (nobody else can read it, my_data() still has it). If
--    the writer takes the task back before anyone logged on it, it is their
--    text again. A text that was never begun is removed instead, so the next
--    owner can write their own.
-- 2. reopen_project(project): any member of the team puts a finished project
--    back (it was final, and one tap by one person). Refused when the team has
--    20 projects of its own already (SP027, 0071).
-- 3. private.team_changes: a student whose team the teacher changed is told
--    once on Home. One row per class, only the student reads it
--    (my_team_changes) and it goes when they have read it (seen_team_change).
--
-- Nobody sees anything they couldn't see before. Standalone after 0074. The
-- app from before works after it. Test: supabase/tests/rls_leaving_and_reopening.sql.
-- =============================================================================

-- 1. WHOSE TEXT ------------------------------------------------------------------

-- 0030's rules for input_mode, after the new one for a new owner.
create or replace function public.keep_task_input_mode()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  doc task_documents%rowtype;
begin
  if new.owner_id is not null
     and new.owner_id is distinct from old.owner_id
     and new.input_mode = old.input_mode then
    select * into doc from task_documents d where d.task_id = new.id;
    if found and new.input_mode = 'document' and doc.user_id <> new.owner_id then
      if doc.char_count = 0 and not exists (select 1 from task_progress p where p.task_id = new.id) then
        delete from task_documents d where d.task_id = new.id;
      else
        new.input_mode := 'manual';
      end if;
      return new;
    end if;
    if found and new.input_mode = 'manual' and new.metric = 'characters' and doc.user_id = new.owner_id
       and not exists (select 1 from task_progress p where p.task_id = new.id and p.source <> 'document')
       and not exists (select 1 from task_sources s where s.task_id = new.id) then
      new.input_mode := 'document';
      return new;
    end if;
  end if;

  if new.input_mode is not distinct from old.input_mode then
    return new;
  end if;
  if new.input_mode = 'document' and exists (select 1 from task_progress where task_id = new.id) then
    raise exception 'a task with progress can''t become a document' using errcode = 'SP006';
  end if;
  if old.input_mode = 'document' and exists (select 1 from task_documents where task_id = new.id and char_count > 0) then
    raise exception 'a document with text can''t go back' using errcode = 'SP006';
  end if;
  return new;
end;
$$;
revoke execute on function public.keep_task_input_mode() from public, anon, authenticated;

-- Those that are stuck today: owned by someone who didn't write the text. The
-- owner doesn't change here, so the rule above is off for this one statement.
-- (A finished project's tasks stay as they are.)
alter table public.project_tasks disable trigger project_tasks_keep_input_mode;
update public.project_tasks t
   set input_mode = 'manual'
  from public.task_documents d, public.projects pr
 where d.task_id = t.id
   and pr.id = t.project_id
   and pr.status = 'active'
   and t.input_mode = 'document'
   and t.owner_id <> d.user_id;
alter table public.project_tasks enable trigger project_tasks_keep_input_mode;

-- 2. REOPENING -------------------------------------------------------------------

create function public.reopen_project(p_project uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  proj projects%rowtype;
begin
  if not public.is_project_member(p_project) then
    raise exception 'not a member of this project' using errcode = '42501';
  end if;
  select * into proj from projects where id = p_project;
  -- As 0071's trigger: lock the team, then count. The teacher's are extra.
  perform 1 from pairings where id = proj.pairing_id for no key update;
  if proj.class_project_id is null
     and (select count(*) from projects
          where pairing_id = proj.pairing_id and status = 'active' and class_project_id is null
            and id <> p_project) >= 20 then
    raise exception 'a team has at most 20 projects of its own at once' using errcode = 'SP027';
  end if;
  update projects set status = 'active', finished_at = null
  where id = p_project and status = 'done';
end;
$$;
revoke execute on function public.reopen_project(uuid) from public, anon;
grant execute on function public.reopen_project(uuid) to authenticated;

-- 3. TELLING A STUDENT THAT THEIR TEAM CHANGED --------------------------------------

-- Hangs on the membership, so leaving the class or deleting the account takes
-- it along. old_team: what became of the team they were in ('none': they had
-- none, 'stays', or 'gone': they were the last one, so it went with its work).
create table private.team_changes (
  user_id uuid not null,
  class_id uuid not null,
  old_team text not null check (old_team in ('none', 'stays', 'gone')),
  changed_at timestamptz not null default now(),
  primary key (user_id, class_id),
  foreign key (user_id, class_id) references public.class_memberships (user_id, class_id) on delete cascade
);
alter table private.team_changes enable row level security;
revoke all on private.team_changes from public, anon, authenticated;

-- Several changes before the student looks: a team that went with its work is
-- what they must hear, and "had none" says less than what came before.
create function private.note_team_change(p_class uuid, p_user uuid, p_old_team text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.team_changes as c (user_id, class_id, old_team)
  values (p_user, p_class, p_old_team)
  on conflict (user_id, class_id) do update
    set changed_at = now(),
        old_team = case when c.old_team = 'gone' or excluded.old_team = 'none' then c.old_team else excluded.old_team end;
$$;
revoke execute on function private.note_team_change(uuid, uuid, text) from public, anon, authenticated;

-- 0053's, and the note. Only the teacher's tools come here (and leaving the
-- class, 0064, where the note goes with the membership).
create or replace function private.place_student(p_class uuid, p_user uuid, p_to uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  current_pod uuid;
  members integer;
  old_team text := 'none';
begin
  if not exists (select 1 from class_memberships where class_id = p_class and user_id = p_user and role = 'student') then
    raise exception 'not a student of this class' using errcode = 'SP003';
  end if;

  select pm.pairing_id into current_pod
  from pairing_members pm join pairings p on p.id = pm.pairing_id
  where pm.user_id = p_user and p.class_id = p_class and p.status = 'active';

  if current_pod is not distinct from p_to then
    return;
  end if;

  if p_to is not null then
    if not exists (select 1 from pairings where id = p_to and class_id = p_class and status = 'active') then
      raise exception 'that team is not in this class' using errcode = '42501';
    end if;
    perform 1 from pairings where id = p_to for update;
    select count(*) into members from pairing_members where pairing_id = p_to;
    if members >= private.team_size_limit(p_class) then
      raise exception 'this team is full' using errcode = 'SP014';
    end if;
  end if;

  if current_pod is not null then
    old_team := 'stays';
    perform 1 from pairings where id = current_pod for update;
    delete from pairing_members where pairing_id = current_pod and user_id = p_user;
    delete from pod_invitations
    where pod_id = current_pod and kind = 'invite' and inviter_id = p_user and status = 'pending';
    if not exists (select 1 from pairing_members where pairing_id = current_pod) then
      delete from pairings where id = current_pod;
      old_team := 'gone';
    end if;
  end if;

  if p_to is not null then
    insert into pairing_members (pairing_id, user_id) values (p_to, p_user);
    delete from pod_invitations where class_id = p_class and invitee_id = p_user and status = 'pending';
  end if;

  perform private.note_team_change(p_class, p_user, old_team);
end;
$$;
revoke execute on function private.place_student(uuid, uuid, uuid) from public, anon, authenticated;

-- 0039's, and the note for both.
create or replace function public.organizer_swap_students(p_class uuid, p_a uuid, p_b uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  pod_a uuid;
  pod_b uuid;
begin
  if not public.is_class_organizer(p_class) then
    raise exception 'only the class organizer can swap students' using errcode = '42501';
  end if;

  select pm.pairing_id into pod_a
  from pairing_members pm join pairings p on p.id = pm.pairing_id
  where pm.user_id = p_a and p.class_id = p_class and p.status = 'active';
  select pm.pairing_id into pod_b
  from pairing_members pm join pairings p on p.id = pm.pairing_id
  where pm.user_id = p_b and p.class_id = p_class and p.status = 'active';

  if pod_a is null or pod_b is null or pod_a = pod_b then
    raise exception 'both students must be in two different teams of this class' using errcode = 'SP017';
  end if;

  -- Lock both teams in a fixed order so two swaps can't deadlock.
  perform 1 from pairings where id in (pod_a, pod_b) order by id for update;

  delete from pairing_members where pairing_id = pod_a and user_id = p_a;
  delete from pairing_members where pairing_id = pod_b and user_id = p_b;
  delete from pod_invitations
  where status = 'pending' and kind = 'invite'
    and ((pod_id = pod_a and inviter_id = p_a) or (pod_id = pod_b and inviter_id = p_b));

  insert into pairing_members (pairing_id, user_id) values (pod_b, p_a), (pod_a, p_b);

  perform private.note_team_change(p_class, p_a, 'stays');
  perform private.note_team_change(p_class, p_b, 'stays');
end;
$$;
revoke execute on function public.organizer_swap_students(uuid, uuid, uuid) from public, anon;
grant execute on function public.organizer_swap_students(uuid, uuid, uuid) to authenticated;

-- What I haven't read yet, and that I have read it.
create function public.my_team_changes()
returns table (class_id uuid, old_team text, changed_at timestamptz)
language sql
security definer
set search_path = ''
stable
as $$
  select c.class_id, c.old_team, c.changed_at
  from private.team_changes c
  where c.user_id = (select auth.uid())
  order by c.changed_at desc;
$$;
revoke execute on function public.my_team_changes() from public, anon;
grant execute on function public.my_team_changes() to authenticated;

create function public.seen_team_change(p_class uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.team_changes c where c.user_id = (select auth.uid()) and c.class_id = p_class;
$$;
revoke execute on function public.seen_team_change(uuid) from public, anon;
grant execute on function public.seen_team_change(uuid) to authenticated;
