-- =============================================================================
-- 0069_auto_done_while_writing.sql — a task is done when its target is reached
-- while writing, too (a bug found on 2026-12-25)
-- =============================================================================
--
-- 0054 marks a counted task done when its total reaches the target, but its
-- trigger ran only for a NEW task_progress entry. 「Study Pods で書く」 saves
-- every few seconds, and the saves of one sitting (30 minutes) all grow the
-- same entry (save_task_document, 0030). So a script that passed its target
-- during a sitting showed 目標に届きました but stayed 未着手 / 進行中 on the
-- board, unless the sitting's first save already reached the target.
--
-- Now the trigger also runs when an entry's amount changes. A changed entry
-- finishes the task only when it takes the total ACROSS the target, the rule
-- 0063 already has for corrections (statusAfterCorrection, lib/tasks.ts):
-- a task reopened to write more isn't closed again by every save.
--
-- Unchanged: a new entry (as in 0054), status-only tasks, tasks without a
-- target, done is never undone here, and an error only warns.
--
-- Tasks that are over their target but open today stay as they are: one that
-- this bug missed can't be told from one that its owner reopened.
--
-- No app change, no new access. Test: supabase/tests/rls_auto_done.sql.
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
begin
  select * into task from public.project_tasks where id = new.task_id;
  if task.id is null or task.status = 'done' or task.metric = 'status' or task.target_amount is null then
    return new;
  end if;
  select coalesce(sum(progress_value), 0) into total from public.task_progress where task_id = new.task_id;
  -- A changed entry: the total was already at the target before it.
  if tg_op = 'UPDATE' and total - new.progress_value + old.progress_value >= task.target_amount then
    return new;
  end if;
  if total >= task.target_amount then
    update public.project_tasks set status = 'done' where id = task.id;
  end if;
  return new;
exception when others then
  raise warning 'auto-done skipped (%)', sqlstate;
  return new;
end;
$$;

revoke execute on function private.auto_done_on_target() from public, anon, authenticated;

drop trigger task_progress_auto_done on public.task_progress;
create trigger task_progress_auto_done
  after insert or update of progress_value on public.task_progress
  for each row execute function private.auto_done_on_target();
