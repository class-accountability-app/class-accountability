-- =============================================================================
-- 0073_started_when_counted.sql — a task has started once its count grows,
-- wherever the count comes from (a bug found on 2026-12-31)
-- =============================================================================
--
-- ＋記録 changed a task from 未着手 to 進行中 (the app did it, after saving the
-- entry). 「Study Pods で書く」 and the Google counting save their numbers
-- another way, so a script at 168 of 2,000 characters still said 未着手 to the
-- team and to the teacher.
--
-- Now the trigger that finishes a task (0054, 0069) also starts it, for every
-- source: a todo task becomes doing when a new entry adds something or an entry
-- grows. Text or slides being taken away start nothing, and nothing goes back
-- to todo by itself. It also holds for a counted task without a target.
--
-- Unchanged: when a task is done (0069), and an error only warns.
--
-- Tasks that say todo today although they have numbers stay as they are: they
-- can't be told from ones that were put back by hand, and the next save starts
-- them.
--
-- No new access. The app stops doing it itself. Test:
-- supabase/tests/rls_auto_done.sql.
-- =============================================================================

create or replace function private.auto_done_on_target()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  task public.project_tasks;
  total numeric;
  grew boolean;
begin
  select * into task from public.project_tasks where id = new.task_id;
  if task.id is null or task.status = 'done' or task.metric = 'status' then
    return new;
  end if;

  if task.target_amount is not null then
    select coalesce(sum(progress_value), 0) into total from public.task_progress where task_id = new.task_id;
    -- Reached. Not by a changed entry whose total was already there before it:
    -- a task reopened to write more isn't closed again by every save (0069).
    if total >= task.target_amount
       and (tg_op = 'INSERT' or total - new.progress_value + old.progress_value < task.target_amount) then
      update public.project_tasks set status = 'done' where id = task.id;
      return new;
    end if;
  end if;

  grew := new.progress_value > case when tg_op = 'UPDATE' then old.progress_value else 0 end;
  if task.status = 'todo' and grew then
    update public.project_tasks set status = 'doing' where id = task.id;
  end if;
  return new;
exception when others then
  raise warning 'auto-done skipped (%)', sqlstate;
  return new;
end;
$$;

revoke execute on function private.auto_done_on_target() from public, anon, authenticated;
