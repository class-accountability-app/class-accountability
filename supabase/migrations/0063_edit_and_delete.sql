-- 0063: who may delete a task or a project, and correct a progress entry
-- (the author's go-ahead of 2026-12-24, with the screens for editing and
-- deleting). Standalone: needs nothing after 0047.
--
-- Before this, 0022's policies let any team member delete any task (with a
-- teammate's writing in it), let a project's creator delete everyone's work,
-- and let nobody-notices deletes happen in finished projects, because 0033's
-- guard only watches inserts and updates. No screen offered any of it; now
-- that screens do, the rules live here (CLAUDE.md, rule 3).
--
--   can_delete_task(task)         in my team's active project, mine or
--                                 nobody's, and holding no text written by
--                                 someone else (0030)
--   can_delete_project(project)   I started it, it is active, it didn't come
--                                 from the class's list (0045 would give it
--                                 again to the next new member), and no
--                                 teammate has logged, written, checked in,
--                                 made a poll or pinned a link in it.
--                                 Otherwise the team finishes it (0033).
--   can_correct_progress(task)    the task is in my team's active project and
--                                 is not counted from a Google file: a sync
--                                 logs the difference from the last count, so
--                                 changing an older entry would leave the
--                                 total wrong for good. The policies add: only
--                                 my own entries, only those logged by hand.
--
-- Editing a task stays open to the whole team, and so does changing its owner
-- (handing over is a rule of the app, 2026-11-12). So "mine or nobody's" stops
-- mistakes, not a determined teammate; "someone else's text" stops both.
--
-- A finished project's title, deadline and rhythm can't change any more
-- either. Cascades (deleting an account, a team, a project) run as the table
-- owner and are not affected by any of this.
-- Test: supabase/tests/rls_edit_and_delete.sql.

create or replace function public.can_delete_task(p_task uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1
    from public.project_tasks t
    join public.projects pr on pr.id = t.project_id
    where t.id = p_task
      and pr.status = 'active'
      and public.is_project_member(t.project_id)
      and (t.owner_id is null or t.owner_id = (select auth.uid()))
      and not exists (
        select 1 from public.task_documents d
        where d.task_id = t.id and d.user_id <> (select auth.uid())
      )
  );
$$;

create or replace function public.can_delete_project(p_project uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1
    from public.projects pr
    where pr.id = p_project
      and pr.status = 'active'
      and pr.created_by = (select auth.uid())
      and pr.class_project_id is null
      and public.is_project_member(pr.id)
      and not exists (
        select 1 from public.project_tasks t
        join public.task_progress tp on tp.task_id = t.id
        where t.project_id = pr.id and tp.user_id <> (select auth.uid())
      )
      and not exists (
        select 1 from public.project_tasks t
        join public.task_documents d on d.task_id = t.id
        where t.project_id = pr.id and d.user_id <> (select auth.uid())
      )
      and not exists (
        select 1 from public.project_checkins c
        where c.project_id = pr.id and c.user_id <> (select auth.uid())
      )
      and not exists (
        select 1 from public.meeting_polls m
        where m.project_id = pr.id and m.created_by is distinct from (select auth.uid())
      )
      and not exists (
        select 1 from public.project_links l
        where l.project_id = pr.id and l.added_by is distinct from (select auth.uid())
      )
  );
$$;

create or replace function public.can_correct_progress(p_task uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1
    from public.project_tasks t
    join public.projects pr on pr.id = t.project_id
    where t.id = p_task
      and pr.status = 'active'
      and public.is_project_member(t.project_id)
      and not exists (select 1 from public.task_sources s where s.task_id = t.id)
  );
$$;

revoke execute on function public.can_delete_task(uuid), public.can_delete_project(uuid),
  public.can_correct_progress(uuid) from public, anon;
grant execute on function public.can_delete_task(uuid), public.can_delete_project(uuid),
  public.can_correct_progress(uuid) to authenticated;

alter policy "delete my pod's tasks" on public.project_tasks
  using ( public.can_delete_task(id) );

alter policy "delete my own project" on public.projects
  using ( public.can_delete_project(id) );

alter policy "edit my pod's project" on public.projects
  using ( status = 'active' and public.is_pod_member(pairing_id) );

alter policy "edit my own manual progress" on public.task_progress
  using ( user_id = (select auth.uid()) and source = 'manual' and public.can_correct_progress(task_id) );

alter policy "delete my own manual progress" on public.task_progress
  using ( user_id = (select auth.uid()) and source = 'manual' and public.can_correct_progress(task_id) );
