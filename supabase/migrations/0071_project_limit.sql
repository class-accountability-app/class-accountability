-- =============================================================================
-- 0071_project_limit.sql — at most 20 of a team's own projects at once
-- =============================================================================
--
-- 0070 limited the tasks in a project (100), but not the projects of a team,
-- so one account could still fill the database with projects. Now a team runs
-- at most 20 projects of its own at the same time (SP027). Finishing or
-- deleting one makes room.
--
-- Not counted and never refused: the projects a teacher gives to every team
-- (class_project_id; a class lists at most 10, 0045). Otherwise one full team
-- would make the teacher's 「プロジェクトを追加」 fail for the whole class, and
-- a student joining a team would miss them. A student can't set that column
-- (projects_keep_class_project_link, 0045, runs before this trigger).
--
-- As in 0070 the limit applies to people: the database's own work (auth.uid()
-- is null) isn't limited. Teams that have more than 20 already keep them.
--
-- Custom error: SP027 "the team has 20 projects". lib/errors.ts maps it.
-- Test: supabase/tests/rls_limits.sql.
-- =============================================================================

-- Locks the team, so two people starting one at the same time can't both see
-- 19 (as 0070's tasks).
create or replace function private.limit_team_projects()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  perform 1 from public.pairings where id = new.pairing_id for no key update;
  if (select count(*) from public.projects
      where pairing_id = new.pairing_id and status = 'active' and class_project_id is null) >= 20 then
    raise exception 'a team has at most 20 projects of its own at once' using errcode = 'SP027';
  end if;
  return new;
end;
$$;
revoke execute on function private.limit_team_projects() from public, anon, authenticated;

create trigger projects_limit
  before insert on public.projects
  for each row when (new.class_project_id is null) execute function private.limit_team_projects();
