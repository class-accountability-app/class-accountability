-- 0061: the end-of-project report for the class's organizer (the author's
-- choice of 2026-12-19, feature PR 2).
--
-- 0046 gave the organizer a read-only board for each ACTIVE project, but no way
-- in to a finished one, and no totals per member. Two read-only security
-- definer functions, like 0046's, which check is_class_organizer() themselves
-- and return nothing for anyone else:
--   organizer_finished_projects(class)  one row per finished project of the
--                                       class's teams, newest first (the list
--                                       on the class page)
--   organizer_project_report(project)   the report's figures as one JSON
--                                       document, or null
--
-- What the report adds to the board, all from data the board already shows:
--   * the day (Tokyo) each task was finished, so the report can say "done
--     late" (project_tasks.done_at, 0044; tasks finished before 0044 have none);
--   * per current member: tasks owned, tasks done, check-ins shared, counted
--     by user id in the database so two members with the same display name
--     are never merged;
--   * how many confirmed meetings have taken place.
-- Still never: text written in Study Pods, a progress entry's memo, 声かけ,
-- presence, poll votes, meeting notes, emails or user ids (0046's list).
-- Check-ins made before private.teacher_view_since() are not counted, as on
-- the board.
--
-- No policy, table or grant on a table changes. Test:
-- supabase/tests/rls_project_report.sql.

create or replace function public.organizer_finished_projects(p_class uuid)
returns table (
  team_no integer,
  team_name text,
  project_id uuid,
  project_title text,
  finished_at timestamptz
)
language sql
security definer
set search_path = ''
stable
as $$
  -- Team numbers as in 0046: active teams of the class in creation order.
  with pods as (
    select p.id, p.name, row_number() over (order by p.created_at, p.id)::integer as team_no
    from public.pairings p
    where p.class_id = p_class and p.status = 'active'
      and public.is_class_organizer(p_class)
  )
  select pods.team_no, pods.name, pr.id, pr.title, pr.finished_at
  from pods
  join public.projects pr on pr.pairing_id = pods.id and pr.status = 'done'
  order by pr.finished_at desc nulls last, pods.team_no, pr.id
  limit 200;
$$;

create or replace function public.organizer_project_report(p_project uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  proj  public.projects;
  pod   public.pairings;
  since timestamptz := private.teacher_view_since();
begin
  select * into proj from public.projects where id = p_project;
  if proj.id is null then
    return null;
  end if;
  select * into pod from public.pairings where id = proj.pairing_id;
  if pod.id is null or not public.is_class_organizer(pod.class_id) then
    return null;
  end if;

  return jsonb_build_object(
    'class_id', pod.class_id,
    'class_name', (select c.name from public.classes c where c.id = pod.class_id),
    'finished_at', proj.finished_at,
    'tasks', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'title', t.title,
        'owner', (select pf.display_name from public.profiles pf where pf.id = t.owner_id),
        'metric', t.metric, 'unit', t.unit, 'target_amount', t.target_amount,
        'status', t.status, 'due', t.due,
        'done_on', case when t.status = 'done' and t.done_at is not null
                        then (t.done_at at time zone 'Asia/Tokyo')::date end,
        'total', case when t.metric = 'status' then null
                      else (select coalesce(sum(tp.progress_value), 0)
                            from public.task_progress tp where tp.task_id = t.id) end
      ) order by t.position, t.created_at, t.id), '[]'::jsonb)
      from public.project_tasks t where t.project_id = proj.id),
    'members', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', pf.display_name,
        'tasks_owned', (select count(*)::integer from public.project_tasks t
                        where t.project_id = proj.id and t.owner_id = pm.user_id),
        'tasks_done', (select count(*)::integer from public.project_tasks t
                       where t.project_id = proj.id and t.owner_id = pm.user_id and t.status = 'done'),
        'checkins', (select count(*)::integer from public.project_checkins pc
                     where pc.project_id = proj.id and pc.user_id = pm.user_id and pc.created_at >= since)
      ) order by pf.display_name, pm.user_id), '[]'::jsonb)
      from public.pairing_members pm
      join public.profiles pf on pf.id = pm.user_id
      where pm.pairing_id = pod.id),
    'checkins_total', (
      select count(*)::integer from public.project_checkins pc
      where pc.project_id = proj.id and pc.created_at >= since),
    'checkins_since', since,
    'meetings_held', (
      select coalesce(jsonb_agg(jsonb_build_object('title', m.title, 'starts_at', m.starts_at)
                                order by m.starts_at), '[]'::jsonb)
      from (
        select mp.title, o.starts_at
        from public.meeting_polls mp
        join public.meeting_poll_options o on o.id = mp.chosen_option_id
        where mp.project_id = proj.id and mp.status = 'confirmed' and o.starts_at <= now()
        order by o.starts_at
        limit 100
      ) m)
  );
end;
$$;

revoke execute on function public.organizer_finished_projects(uuid) from public, anon;
revoke execute on function public.organizer_project_report(uuid) from public, anon;
grant execute on function public.organizer_finished_projects(uuid) to authenticated;
grant execute on function public.organizer_project_report(uuid) to authenticated;
