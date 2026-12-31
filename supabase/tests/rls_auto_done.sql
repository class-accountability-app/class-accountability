-- =============================================================================
-- rls_auto_done.sql — tests for 0054 and 0069 (done as soon as the target is
-- reached, also when the entry that reaches it is an existing one that grew)
-- and 0073 (started as soon as the count grows, wherever it comes from)
-- =============================================================================
-- ONE transaction that ends in ROLLBACK, like the other files here.
-- Success is the final row: result = 'all RLS tests passed'.
--
-- Cast (all @andrew.ac.jp): A, B teammates in team F (project J); A owns
-- T1 (count, target 10), T2 (count, no target) and T3 (characters, target 100);
-- B owns T4 (count, target 5); A owns T5 (characters, target 100, for writing).
-- =============================================================================

begin;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000054a1', 'rls-test-ada@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000054b2', 'rls-test-adb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000054e5', 'rls-test-ado@andrew.ac.jp', 'authenticated', 'authenticated');

insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000054c1a5', 'RLS test class K', 'Test', 'test', '00000000-0000-4000-8000-0000000054e5');

insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000054a1', '00000000-0000-4000-8000-00000054c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000054b2', '00000000-0000-4000-8000-00000054c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000054e5', '00000000-0000-4000-8000-00000054c1a5', 'organizer')
on conflict (user_id, class_id) do nothing;

insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000054f1', '00000000-0000-4000-8000-00000054c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000054f1', '00000000-0000-4000-8000-0000000054a1'),
  ('00000000-0000-4000-8000-0000000054f1', '00000000-0000-4000-8000-0000000054b2');
insert into public.projects (id, pairing_id, title, created_by) values
  ('00000000-0000-4000-8000-000000540001', '00000000-0000-4000-8000-0000000054f1', 'J',
   '00000000-0000-4000-8000-0000000054a1');
insert into public.project_tasks (id, project_id, title, owner_id, metric, unit, target_amount, status) values
  ('00000000-0000-4000-8000-000000540101', '00000000-0000-4000-8000-000000540001', 'T1',
   '00000000-0000-4000-8000-0000000054a1', 'count', 'slides', 10, 'todo'),
  ('00000000-0000-4000-8000-000000540102', '00000000-0000-4000-8000-000000540001', 'T2',
   '00000000-0000-4000-8000-0000000054a1', 'count', 'slides', null, 'todo'),
  ('00000000-0000-4000-8000-000000540103', '00000000-0000-4000-8000-000000540001', 'T3',
   '00000000-0000-4000-8000-0000000054a1', 'characters', null, 100, 'doing'),
  ('00000000-0000-4000-8000-000000540104', '00000000-0000-4000-8000-000000540001', 'T4',
   '00000000-0000-4000-8000-0000000054b2', 'count', 'slides', 5, 'todo'),
  ('00000000-0000-4000-8000-000000540105', '00000000-0000-4000-8000-000000540001', 'T5',
   '00000000-0000-4000-8000-0000000054a1', 'characters', null, 100, 'todo');

-- The trigger runs the new function, and the Google-only one is gone.
do $$
begin
  if not exists (select 1 from pg_trigger tg join pg_proc p on p.oid = tg.tgfoid
                 where tg.tgname = 'task_progress_auto_done' and p.proname = 'auto_done_on_target') then
    raise exception 'FAIL: task_progress_auto_done should call private.auto_done_on_target';
  end if;
  if exists (select 1 from pg_proc where proname = 'auto_done_from_google') then
    raise exception 'FAIL: the Google-only auto-done function should be dropped';
  end if;
end $$;

-- As A: entries by hand.
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000054a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  a constant uuid := '00000000-0000-4000-8000-0000000054a1';
  t1 constant uuid := '00000000-0000-4000-8000-000000540101';
  t2 constant uuid := '00000000-0000-4000-8000-000000540102';
  t3 constant uuid := '00000000-0000-4000-8000-000000540103';
begin
  -- Below the target: not done.
  insert into public.task_progress (task_id, user_id, progress_value, client_id, source)
  values (t1, a, 4, gen_random_uuid(), 'manual');
  if (select status from public.project_tasks where id = t1) <> 'doing' then
    raise exception 'FAIL: 4 of 10 should be under way, not to do and not done (0073)';
  end if;

  -- Reaching it exactly: done, with done_at stamped (0044).
  insert into public.task_progress (task_id, user_id, progress_value, client_id, source)
  values (t1, a, 6, gen_random_uuid(), 'manual');
  if (select status from public.project_tasks where id = t1) <> 'done'
     or (select done_at from public.project_tasks where id = t1) is null then
    raise exception 'FAIL: 10 of 10 by hand should be done, with done_at';
  end if;

  -- More after done: still done, no error.
  insert into public.task_progress (task_id, user_id, progress_value, client_id, source)
  values (t1, a, 3, gen_random_uuid(), 'manual');
  if (select status from public.project_tasks where id = t1) <> 'done' then
    raise exception 'FAIL: a done task should stay done';
  end if;

  -- No target: never done automatically.
  insert into public.task_progress (task_id, user_id, progress_value, client_id, source)
  values (t2, a, 500, gen_random_uuid(), 'manual');
  if (select status from public.project_tasks where id = t2) <> 'doing' then
    raise exception 'FAIL: a task without a target should be under way, and never done by itself';
  end if;

  -- Characters by hand, passing the target in one entry.
  insert into public.task_progress (task_id, user_id, progress_value, client_id, source)
  values (t3, a, 120, gen_random_uuid(), 'manual');
  if (select status from public.project_tasks where id = t3) <> 'done' then
    raise exception 'FAIL: 120 of 100 characters should be done';
  end if;

  -- Reopened by hand, then another entry: reached again, so done again.
  update public.project_tasks set status = 'doing' where id = t1;
  insert into public.task_progress (task_id, user_id, progress_value, client_id, source)
  values (t1, a, 1, gen_random_uuid(), 'manual');
  if (select status from public.project_tasks where id = t1) <> 'done' then
    raise exception 'FAIL: an entry on a reopened task over its target should mark it done again';
  end if;

  -- A can't log on B's task, so can't finish it either.
  begin
    insert into public.task_progress (task_id, user_id, progress_value, client_id, source)
    values ('00000000-0000-4000-8000-000000540104', a, 5, gen_random_uuid(), 'manual');
    raise exception 'FAIL: A must not log on B''s task';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 0069: writing in the app. The saves of one sitting all grow the same entry
-- (0030), so the target is reached by an UPDATE, not by a new entry.
do $$
declare
  t5 constant uuid := '00000000-0000-4000-8000-000000540105';
  doc constant jsonb := '{"type":"doc","content":[{"type":"paragraph"}]}';
begin
  update public.project_tasks set input_mode = 'document' where id = t5;
  perform public.save_task_document(t5, 0, doc, 40);
  if (select status from public.project_tasks where id = t5) <> 'doing' then
    raise exception 'FAIL: 40 of 100 written characters should be under way (0073)';
  end if;

  -- Put back by hand: cutting text or saving the same count leaves it there,
  -- writing more starts it again.
  update public.project_tasks set status = 'todo' where id = t5;
  perform public.save_task_document(t5, 1, doc, 30);
  perform public.save_task_document(t5, 2, doc, 30);
  if (select status from public.project_tasks where id = t5) <> 'todo' then
    raise exception 'FAIL: a save that adds nothing must not start a task';
  end if;

  perform public.save_task_document(t5, 3, doc, 99);
  if (select status from public.project_tasks where id = t5) <> 'doing' then
    raise exception 'FAIL: 99 of 100 characters, grown in one sitting, should be under way';
  end if;

  perform public.save_task_document(t5, 4, doc, 100);
  if (select count(*) from public.task_progress where task_id = t5) <> 1 then
    raise exception 'FAIL: these saves should share one entry, or this test proves nothing';
  end if;
  if (select status from public.project_tasks where id = t5) <> 'done'
     or (select done_at from public.project_tasks where id = t5) is null then
    raise exception 'FAIL: a later save that reaches 100 of 100 should be done, with done_at';
  end if;

  -- Reopened by hand to keep writing: the next saves leave it open.
  update public.project_tasks set status = 'doing' where id = t5;
  perform public.save_task_document(t5, 5, doc, 130);
  if (select status from public.project_tasks where id = t5) <> 'doing' then
    raise exception 'FAIL: a save above the target must not close a task that was reopened';
  end if;

  -- Cut back below the target, then over it again: that is reaching it again.
  perform public.save_task_document(t5, 6, doc, 80);
  if (select status from public.project_tasks where id = t5) <> 'doing' then
    raise exception 'FAIL: going below the target must change nothing';
  end if;
  perform public.save_task_document(t5, 7, doc, 105);
  if (select status from public.project_tasks where id = t5) <> 'done' then
    raise exception 'FAIL: crossing the target again should be done again';
  end if;

  -- Deleting text later never reopens it (0054).
  perform public.save_task_document(t5, 8, doc, 20);
  if (select status from public.project_tasks where id = t5) <> 'done' then
    raise exception 'FAIL: done must not be undone by a save';
  end if;
end $$;

reset role;
do $$
begin
  if (select status from public.project_tasks where id = '00000000-0000-4000-8000-000000540104') = 'done' then
    raise exception 'FAIL: B''s task must be untouched';
  end if;

  -- 0073: a count from Google starts a task too, and a shrinking one doesn't.
  insert into public.task_progress (task_id, user_id, progress_value, source)
  values ('00000000-0000-4000-8000-000000540104', '00000000-0000-4000-8000-0000000054b2', 2, 'google_slides');
  if (select status from public.project_tasks where id = '00000000-0000-4000-8000-000000540104') <> 'doing' then
    raise exception 'FAIL: 2 of 5 slides counted in Google should be under way';
  end if;
  update public.project_tasks set status = 'todo' where id = '00000000-0000-4000-8000-000000540104';
  insert into public.task_progress (task_id, user_id, progress_value, source)
  values ('00000000-0000-4000-8000-000000540104', '00000000-0000-4000-8000-0000000054b2', -1, 'google_slides');
  if (select status from public.project_tasks where id = '00000000-0000-4000-8000-000000540104') <> 'todo' then
    raise exception 'FAIL: slides taken away must not start a task';
  end if;
end $$;

select 'all RLS tests passed' as result;

rollback;
