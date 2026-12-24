-- =============================================================================
-- rls_db_hardening.sql — tests for 0060 (search_path, auth.uid() in policies,
-- indexes on foreign keys)
-- =============================================================================
-- ONE transaction that ends in ROLLBACK, like the other files here. It only
-- reads the catalog: what each table allows is checked by the other files
-- (dry60.sql runs them with 0060 to show nothing changed).
-- Success is the final row: result = 'all RLS tests passed'.
-- =============================================================================

begin;

-- 1. The nine functions have a fixed search_path.
do $$
declare
  missing text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into missing
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where (n.nspname, p.proname) in (
           ('public', 'keep_class_project_link'), ('public', 'keep_project_identity'),
           ('public', 'keep_task_progress_identity'), ('public', 'set_task_progress_time'),
           ('public', 'keep_task_source'), ('public', 'keep_meeting_vote_identity'),
           ('public', 'keep_project_status'), ('public', 'checkin_round_start'),
           ('private', 'teacher_view_since'))
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%');
  if missing is not null then
    raise exception 'FAIL: these functions have no fixed search_path: %', missing;
  end if;
  -- And they all still exist (a typo above would pass silently otherwise).
  if (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where (n.nspname, p.proname) in (
           ('public', 'keep_class_project_link'), ('public', 'keep_project_identity'),
           ('public', 'keep_task_progress_identity'), ('public', 'set_task_progress_time'),
           ('public', 'keep_task_source'), ('public', 'keep_meeting_vote_identity'),
           ('public', 'keep_project_status'), ('public', 'checkin_round_start'),
           ('private', 'teacher_view_since'))) <> 9 then
    raise exception 'FAIL: expected the nine functions 0060 fixes';
  end if;
end $$;

-- 2. No policy in public calls auth.uid() per row: every call is inside
--    (select auth.uid()), which pg_policies prints as "( SELECT auth.uid() AS uid)".
do $$
declare
  bad text;
begin
  select string_agg(tablename || ': ' || policyname, '; ') into bad
    from pg_policies
   where schemaname = 'public'
     and replace(coalesce(qual, '') || ' ' || coalesce(with_check, ''),
                 '( SELECT auth.uid() AS uid)', '') like '%auth.uid()%';
  if bad is not null then
    raise exception 'FAIL: these policies call auth.uid() once per row: %', bad;
  end if;
end $$;

-- 3. Every foreign key in public has an index whose leading columns are the
--    key's columns.
do $$
declare
  bad text;
begin
  select string_agg(c.conrelid::regclass::text || ' (' || c.conname || ')', ', ') into bad
    from pg_constraint c
    join pg_namespace n on n.oid = c.connamespace
   where c.contype = 'f'
     and n.nspname = 'public'
     and not exists (
       select 1 from pg_index i
        where i.indrelid = c.conrelid
          and (string_to_array(i.indkey::text, ' ')::int2[])[1:cardinality(c.conkey)] = c.conkey
     );
  if bad is not null then
    raise exception 'FAIL: these foreign keys have no index: %', bad;
  end if;
end $$;

select 'all RLS tests passed' as result;

rollback;
