-- =============================================================================
-- dry60.sql — dry run of 0060 with tests
-- =============================================================================
-- Paste this whole file into the Supabase dashboard's SQL editor and run it.
-- It is ONE transaction that ends in ROLLBACK: nothing is kept. Success is the
-- final row: result = 'dry run passed: 0060 with 10 tests'. A failure
-- shows 'FAIL: ...' instead.
-- Made from the migrations and rls_db_hardening, rls_display_name_nudges, rls_class_link_pods, rls_planning_tools, rls_team_presence, rls_team_away, rls_team_join_code, rls_project_lifecycle, rls_class_project_list, rls_organizer_tools (each without its own begin/rollback;
-- comment lines left out, each rolled
-- back to a savepoint, so tests can use the same made-up users). Regenerate it if any of those files change.
-- =============================================================================
begin;
set local lock_timeout = '10s';
alter function public.keep_class_project_link() set search_path = '';
alter function public.keep_project_identity() set search_path = '';
alter function public.keep_task_progress_identity() set search_path = '';
alter function public.set_task_progress_time() set search_path = '';
alter function public.keep_task_source() set search_path = '';
alter function public.keep_meeting_vote_identity() set search_path = '';
alter function public.keep_project_status() set search_path = '';
alter function public.checkin_round_start(date, integer, date) set search_path = '';
alter function private.teacher_view_since() set search_path = '';
alter policy "read own profile" on public.profiles
  using (id = (select auth.uid()));
alter policy "update own profile" on public.profiles
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));
alter policy "read classmates profiles" on public.profiles
  using (exists (
    select 1
      from public.class_memberships mine
      join public.class_memberships theirs on theirs.class_id = mine.class_id
     where mine.user_id = (select auth.uid())
       and mine.role = 'student'
       and theirs.user_id = profiles.id
       and theirs.role = 'student'
  ));
alter policy "read my classes" on public.classes
  using (public.is_class_member(id) or created_by = (select auth.uid()));
alter policy "approved accounts create classes" on public.classes
  with check (
    created_by = (select auth.uid())
    and exists (
      select 1 from public.profiles p
       where p.id = (select auth.uid()) and p.can_create_classes
    )
  );
alter policy "read own and classmates memberships" on public.class_memberships
  using (user_id = (select auth.uid()) or (role = 'student' and public.is_class_student(class_id)));
alter policy "read own nudges" on public.nudges
  using (from_user_id = (select auth.uid()) or to_user_id = (select auth.uid()));
alter policy "send nudges to podmates only" on public.nudges
  with check (from_user_id = (select auth.uid()) and public.shares_pod(to_user_id, pairing_id));
alter policy "read own pod memberships" on public.pairing_members
  using (user_id = (select auth.uid()));
alter policy "act on an invitation" on public.pod_invitations
  using (
    (kind = 'invite' and invitee_id = (select auth.uid()))
    or (kind = 'request' and public.is_pod_member(pod_id))
  )
  with check (
    (kind = 'invite' and invitee_id = (select auth.uid()))
    or (kind = 'request' and public.is_pod_member(pod_id))
  );
alter policy "read invitations i'm party to" on public.pod_invitations
  using (
    inviter_id = (select auth.uid())
    or invitee_id = (select auth.uid())
    or public.is_pod_member(pod_id)
  );
alter policy "request to join a pod" on public.pod_invitations
  with check (
    kind = 'request'
    and inviter_id = (select auth.uid())
    and invitee_id = (select auth.uid())
    and public.is_class_student(class_id)
  );
alter policy "send an invite" on public.pod_invitations
  with check (
    kind = 'invite'
    and inviter_id = (select auth.uid())
    and public.is_pod_member(pod_id)
    and exists (
      select 1 from public.class_memberships cm
       where cm.class_id = pod_invitations.class_id
         and cm.user_id = pod_invitations.invitee_id
         and cm.role = 'student'
    )
  );
alter policy "team writes meeting notes" on public.meeting_notes
  with check (public.is_poll_member(poll_id) and updated_by = (select auth.uid()));
alter policy "team edits meeting notes" on public.meeting_notes
  using (public.is_poll_member(poll_id))
  with check (public.is_poll_member(poll_id) and updated_by = (select auth.uid()));
alter policy "read my own presence" on public.member_presence
  using (user_id = (select auth.uid()));
create index if not exists classes_created_by_idx on public.classes (created_by);
create index if not exists pairings_class_id_idx on public.pairings (class_id);
create index if not exists nudges_pairing_id_idx on public.nudges (pairing_id);
create index if not exists pod_invitations_inviter_id_idx on public.pod_invitations (inviter_id);
create index if not exists projects_class_project_id_idx on public.projects (class_project_id);
create index if not exists projects_created_by_idx on public.projects (created_by);
create index if not exists project_checkins_user_id_idx on public.project_checkins (user_id);
create index if not exists meeting_polls_chosen_option_id_idx on public.meeting_polls (chosen_option_id);
create index if not exists meeting_polls_created_by_idx on public.meeting_polls (created_by);
create index if not exists push_events_announcement_id_idx on public.push_events (announcement_id);
create index if not exists push_events_class_id_idx on public.push_events (class_id);
create index if not exists push_events_poll_id_idx on public.push_events (poll_id);
create index if not exists push_events_project_id_idx on public.push_events (project_id);
create index if not exists push_events_task_id_idx on public.push_events (task_id);
create index if not exists task_document_versions_task_user_idx on public.task_document_versions (task_id, user_id);
create index if not exists class_announcements_created_by_idx on public.class_announcements (created_by);
create index if not exists meeting_notes_updated_by_idx on public.meeting_notes (updated_by);
create index if not exists project_links_added_by_idx on public.project_links (added_by);
select 'rls_db_hardening';
savepoint one_test;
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
rollback to savepoint one_test;
select 'rls_display_name_nudges';
savepoint one_test;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000000a1', 'rls-test-a@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000b2', 'rls-test-b@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000c3', 'rls-test-c@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000d4', 'rls-test-d@andrew.ac.jp', 'authenticated', 'authenticated');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000000c1a5', 'RLS test class', 'Test', 'test',
   '00000000-0000-4000-8000-0000000000a1');
insert into public.class_memberships (user_id, class_id) values
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-00000000c1a5'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-00000000c1a5'),
  ('00000000-0000-4000-8000-0000000000c3', '00000000-0000-4000-8000-00000000c1a5');
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-00000000c1a5'),
  ('00000000-0000-4000-8000-0000000000f2', '00000000-0000-4000-8000-00000000c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000a1'),
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000b2'),
  ('00000000-0000-4000-8000-0000000000f2', '00000000-0000-4000-8000-0000000000c3');
do $$
begin
  if (select count(*) from public.profiles
      where id::text like '00000000-0000-4000-8000-0000000000%'
        and name_chosen_at is null
        and display_name like 'rls-test-_') <> 4 then
    raise exception 'FAIL: signup trigger should create 4 profiles named after the local part, not chosen';
  end if;
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  a constant uuid := '00000000-0000-4000-8000-0000000000a1';
  b constant uuid := '00000000-0000-4000-8000-0000000000b2';
  c constant uuid := '00000000-0000-4000-8000-0000000000c3';
  d constant uuid := '00000000-0000-4000-8000-0000000000d4';
  p1 constant uuid := '00000000-0000-4000-8000-0000000000f1';
  p2 constant uuid := '00000000-0000-4000-8000-0000000000f2';
  n integer;
begin
  update public.profiles set display_name = 'あき' where id = a;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: A could not update their own display_name'; end if;
  if (select display_name from public.profiles where id = a) <> 'あき' then
    raise exception 'FAIL: A''s new display_name was not stored';
  end if;
  if (select name_chosen_at from public.profiles where id = a) is null then
    raise exception 'FAIL: saving a name did not set name_chosen_at';
  end if;
  update public.profiles set display_name = 'hacked' where id = b;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: A updated B''s display_name'; end if;
  begin
    update public.profiles set name_chosen_at = now() where id = a;
    raise exception 'FAIL: A could set name_chosen_at directly';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.profiles set university = 'x' where id = a;
    raise exception 'FAIL: A could update university';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.profiles (id, display_name) values (gen_random_uuid(), 'x');
    raise exception 'FAIL: a client could insert a profile';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.profiles set display_name = '' where id = a;
    raise exception 'FAIL: empty name accepted';
  exception when check_violation then null;
  end;
  begin
    update public.profiles set display_name = ' あき' where id = a;
    raise exception 'FAIL: leading space accepted';
  exception when check_violation then null;
  end;
  begin
    update public.profiles set display_name = 'あき　' where id = a;  -- U+3000
    raise exception 'FAIL: trailing full-width space accepted';
  exception when check_violation then null;
  end;
  begin
    update public.profiles set display_name = e'あ\nき' where id = a;
    raise exception 'FAIL: control character accepted';
  exception when check_violation then null;
  end;
  begin
    update public.profiles set display_name = repeat('あ', 81) where id = a;
    raise exception 'FAIL: 81 code points accepted';
  exception when check_violation then null;
  end;
  if (select count(*) from public.profiles where id in (a, b, c)) <> 3 then
    raise exception 'FAIL: A should see their own, podmate B''s and classmate C''s profile';
  end if;
  if exists (select 1 from public.profiles where id = d) then
    raise exception 'FAIL: A can see D, who is not in any of A''s classes';
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'profiles'
               and column_name ilike '%mail%') then
    raise exception 'FAIL: profiles has an email column';
  end if;
  begin
    perform 1 from auth.users limit 1;
    raise exception 'FAIL: authenticated can read auth.users';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.nudges (from_user_id, to_user_id, pairing_id, type, content)
    values (a, c, p1, 'question_prompt', 'not my podmate');
    raise exception 'FAIL: A nudged C, who is not in A''s pod';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.nudges (from_user_id, to_user_id, pairing_id, type, content)
    values (a, b, p2, 'question_prompt', 'someone else''s pod');
    raise exception 'FAIL: A nudged B with pairing_id of a pod neither is in';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.nudges (from_user_id, to_user_id, pairing_id, type, content)
    values (b, a, p1, 'question_prompt', 'pretending to be B');
    raise exception 'FAIL: A sent a nudge as B';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.nudges (from_user_id, to_user_id, pairing_id, type, content, created_at)
    values (a, b, p1, 'question_prompt', '1', now() - interval '365 days');
  exception when others then
    raise exception 'FAIL: A''s normal nudge to podmate B was refused (%: %)', sqlstate, sqlerrm;
  end;
  begin
    insert into public.nudges (from_user_id, to_user_id, pairing_id, type, content)
    values (a, b, p1, 'question_prompt', '2');
    insert into public.nudges (from_user_id, to_user_id, pairing_id, type, content)
    values (a, b, p1, 'question_prompt', '3');
  exception when others then
    raise exception 'FAIL: the 2nd or 3rd nudge in 24 hours was refused (%: %)', sqlstate, sqlerrm;
  end;
  if (select count(*) from public.nudges where from_user_id = a and to_user_id = b) <> 3 then
    raise exception 'FAIL: expected exactly 3 nudges from A to B before the limit';
  end if;
  if exists (select 1 from public.nudges
             where from_user_id = a and created_at < now() - interval '1 minute') then
    raise exception 'FAIL: a client-sent created_at was kept';
  end if;
  begin
    insert into public.nudges (from_user_id, to_user_id, pairing_id, type, content)
    values (a, b, p1, 'question_prompt', '4');
    raise exception 'FAIL: the 4th nudge in 24 hours was accepted';
  exception when sqlstate 'SP001' then null;
  end;
  begin
    insert into public.nudges (from_user_id, to_user_id, pairing_id, type, content, created_at)
    values (a, b, p1, 'question_prompt', '4, backdated', now() - interval '2 days');
    raise exception 'FAIL: a backdated 4th nudge got past the limit';
  exception when sqlstate 'SP001' then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    insert into public.nudges (from_user_id, to_user_id, pairing_id, type, content)
    values ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000a1',
            '00000000-0000-4000-8000-0000000000f1', 'question_prompt', 'back at you');
  exception when others then
    raise exception 'FAIL: B could not nudge A although A is the one at the limit (%: %)', sqlstate, sqlerrm;
  end;
  if (select display_name from public.profiles
      where id = '00000000-0000-4000-8000-0000000000a1') <> 'あき' then
    raise exception 'FAIL: B does not see podmate A''s chosen name';
  end if;
  if (select count(*) from public.nudges) <> 4 then
    raise exception 'FAIL: B should see exactly the 3 nudges received and 1 sent';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000000c3","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  update public.profiles set display_name = display_name
  where id = '00000000-0000-4000-8000-0000000000c3';
  if (select name_chosen_at from public.profiles
      where id = '00000000-0000-4000-8000-0000000000c3') is null then
    raise exception 'FAIL: keeping the same name did not mark it chosen';
  end if;
  if exists (select 1 from public.nudges) then
    raise exception 'FAIL: C can read nudges between A and B';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000000d4","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if (select count(*) from public.profiles) <> 1 then
    raise exception 'FAIL: D should see only their own profile';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
do $$
begin
  if exists (select 1 from public.profiles) then
    raise exception 'FAIL: anon can read profiles';
  end if;
  begin
    update public.profiles set display_name = 'anon';
    raise exception 'FAIL: anon can update profiles';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
rollback to savepoint one_test;
select 'rls_class_link_pods';
savepoint one_test;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000000a1', 'rls-test-a@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000b2', 'rls-test-b@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000c3', 'rls-test-c@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000d4', 'rls-test-d@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000e5', 'rls-test-e@andrew.ac.jp', 'authenticated', 'authenticated');
insert into public.classes (id, name, university, term, created_by, join_code) values
  ('00000000-0000-4000-8000-00000000c1a5', 'RLS test class', 'Test', 'test',
   '00000000-0000-4000-8000-0000000000a1', 'AAAAAAAA');
insert into public.class_memberships (user_id, class_id) values
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-00000000c1a5'),
  ('00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-00000000c1a5'),
  ('00000000-0000-4000-8000-0000000000c3', '00000000-0000-4000-8000-00000000c1a5'),
  ('00000000-0000-4000-8000-0000000000e5', '00000000-0000-4000-8000-00000000c1a5');
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-00000000c1a5'),
  ('00000000-0000-4000-8000-0000000000f2', '00000000-0000-4000-8000-00000000c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000a1'),
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000b2'),
  ('00000000-0000-4000-8000-0000000000f2', '00000000-0000-4000-8000-0000000000e5');
do $$
declare
  code text := (select join_code from public.classes
                where id = '00000000-0000-4000-8000-00000000c1a5');
begin
  if code = 'AAAAAAAA' or code !~ '^[A-HJKMNP-Z2-9]{8}$' then
    raise exception 'FAIL: the insert trigger did not pick a join code (got %)', code;
  end if;
  if exists (select 1 from public.classes where join_code is null) then
    raise exception 'FAIL: a class has no join code';
  end if;
  begin
    insert into public.pairing_members (pairing_id, user_id) values
      ('00000000-0000-4000-8000-0000000000f2', '00000000-0000-4000-8000-0000000000a1');
    raise exception 'FAIL: A was added to a second pod in the same class';
  exception when sqlstate 'SP002' then null;
  end;
end $$;
update public.profiles set can_create_classes = true
where id = '00000000-0000-4000-8000-0000000000c3';
select set_config('rls_test.k_code',
  (select join_code from public.classes where id = '00000000-0000-4000-8000-00000000c1a5'), true);
create policy "rls test: update classes" on public.classes
  for update to authenticated using (true) with check (true);
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000000c3","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  k constant uuid := '00000000-0000-4000-8000-00000000c1a5';
  p1 constant uuid := '00000000-0000-4000-8000-0000000000f1';
  code text := (select join_code from public.classes where id = k);
  r record;
  n integer;
  new_pod uuid;
  other_class uuid;
begin
  select * into r from public.class_by_join_code(code);
  if r.id is distinct from k or r.member_count <> 4 or not r.is_member then
    raise exception 'FAIL: lookup by code for a member returned %', r;
  end if;
  select * into r from public.class_by_join_code(
    ' ' || lower(substr(code, 1, 4)) || '-' || lower(substr(code, 5)) || ' ');
  if r.id is distinct from k then
    raise exception 'FAIL: lookup ignored case/hyphen normalisation';
  end if;
  if exists (select 1 from public.class_by_join_code('ZZZZZZZZ') where id = k)
     or (select count(*) from public.class_by_join_code('not-a-code')) <> 0 then
    raise exception 'FAIL: an invalid code found a class';
  end if;
  insert into public.classes (name, university, term, created_by, join_code)
  values ('RLS test class 2', 'Test', 'test', '00000000-0000-4000-8000-0000000000c3', 'BBBBBBBB')
  returning id into other_class;
  if (select join_code from public.classes where id = other_class) = 'BBBBBBBB' then
    raise exception 'FAIL: a client chose its own join code';
  end if;
  begin
    update public.classes set join_code = 'CCCCCCCC' where id = k;
    raise exception 'FAIL: a client changed join_code';
  exception when insufficient_privilege then null;
  end;
  if (select join_code from public.classes where id = k) <> code then
    raise exception 'FAIL: join_code changed';
  end if;
  update public.classes set term = 'test 2' where id = k;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: the join_code guard blocked an unrelated update'; end if;
  begin
    insert into public.pairing_members (pairing_id, user_id)
    values (p1, '00000000-0000-4000-8000-0000000000c3');
    raise exception 'FAIL: C inserted themselves into a pod directly';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.pairings (class_id) values (k);
    raise exception 'FAIL: C created a pod row directly';
  exception when insufficient_privilege then null;
  end;
  new_pod := public.create_pod(k);
  if (select count(*) from public.pairing_members where pairing_id = new_pod) <> 1 then
    raise exception 'FAIL: create_pod did not add C to the new pod';
  end if;
  begin
    perform public.create_pod(k);
    raise exception 'FAIL: C created a second pod in the same class';
  exception when sqlstate 'SP002' then null;
  end;
  if (select count(*) from public.pairings where class_id = k) <> 3 then
    raise exception 'FAIL: a refused create_pod left a pod behind';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
insert into public.pod_invitations (pod_id, class_id, inviter_id, invitee_id, kind) values
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-00000000c1a5',
   '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000e5', 'invite');
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000000e5","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  inv uuid := (select id from public.pod_invitations
               where invitee_id = '00000000-0000-4000-8000-0000000000e5' and status = 'pending');
begin
  begin
    perform public.accept_pod_invitation(inv);
    raise exception 'FAIL: E accepted an invite into a second pod';
  exception when sqlstate 'SP002' then null;
  end;
  if exists (select 1 from public.pairing_members
             where pairing_id = '00000000-0000-4000-8000-0000000000f1'
               and user_id = '00000000-0000-4000-8000-0000000000e5') then
    raise exception 'FAIL: E ended up in P1';
  end if;
  if (select status from public.pod_invitations where id = inv) <> 'pending' then
    raise exception 'FAIL: a refused accept still changed the invitation';
  end if;
  update public.pod_invitations set status = 'declined' where id = inv;
  insert into public.pod_invitations (pod_id, class_id, inviter_id, invitee_id, kind) values
    ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-00000000c1a5',
     '00000000-0000-4000-8000-0000000000e5', '00000000-0000-4000-8000-0000000000e5', 'request');
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  req uuid := (select id from public.pod_invitations
               where kind = 'request' and invitee_id = '00000000-0000-4000-8000-0000000000e5');
begin
  begin
    perform public.accept_pod_invitation(req);
    raise exception 'FAIL: A approved a request from someone already in another pod';
  exception when sqlstate 'SP002' then null;
  end;
  update public.pod_invitations set status = 'declined' where id = req;
  insert into public.pod_invitations (pod_id, class_id, inviter_id, invitee_id, kind) values
    ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-00000000c1a5',
     '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000e5', 'invite');
  begin
    insert into public.pod_invitations (pod_id, class_id, inviter_id, invitee_id, kind) values
      ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-00000000c1a5',
       '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000e5', 'invite');
    raise exception 'FAIL: two pending invitations for the same person and pod';
  exception when unique_violation then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000000e5","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  n integer;
begin
  update public.pod_invitations set status = 'declined'
  where invitee_id = '00000000-0000-4000-8000-0000000000e5'
    and kind = 'invite' and status = 'pending';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FAIL: E could not decline a second invite to the same pod'; end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000000d4","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  k constant uuid := '00000000-0000-4000-8000-00000000c1a5';
  r record;
begin
  select * into r from public.class_by_join_code(current_setting('rls_test.k_code'));
  if r.id is distinct from k or r.is_member or r.member_count <> 4 then
    raise exception 'FAIL: lookup for a non-member returned %', r;
  end if;
  if exists (select 1 from public.class_memberships where class_id = k) then
    raise exception 'FAIL: D can read the class''s memberships';
  end if;
  begin
    perform public.create_pod(k);
    raise exception 'FAIL: D created a pod in a class they are not in';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
do $$
begin
  begin
    perform public.class_by_join_code('AAAAAAAA');
    raise exception 'FAIL: anon can look up a class by code';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.create_pod('00000000-0000-4000-8000-00000000c1a5');
    raise exception 'FAIL: anon can call create_pod';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
rollback to savepoint one_test;
select 'rls_planning_tools';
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
rollback to savepoint one_test;
select 'rls_team_presence';
savepoint one_test;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000035a1', 'rls-test-pra@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000035b2', 'rls-test-prb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000035c3', 'rls-test-prc@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000035e5', 'rls-test-pro@andrew.ac.jp', 'authenticated', 'authenticated');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000035c1a5', 'RLS test class K', 'Test', 'test',
   '00000000-0000-4000-8000-0000000035e5');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000035a1', '00000000-0000-4000-8000-00000035c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000035b2', '00000000-0000-4000-8000-00000035c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000035c3', '00000000-0000-4000-8000-00000035c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000035e5', '00000000-0000-4000-8000-00000035c1a5', 'organizer');
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000035f1', '00000000-0000-4000-8000-00000035c1a5'),
  ('00000000-0000-4000-8000-0000000035f2', '00000000-0000-4000-8000-00000035c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000035f1', '00000000-0000-4000-8000-0000000035a1'),
  ('00000000-0000-4000-8000-0000000035f1', '00000000-0000-4000-8000-0000000035b2'),
  ('00000000-0000-4000-8000-0000000035f2', '00000000-0000-4000-8000-0000000035c3');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000035a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  r record;
begin
  perform public.touch_presence();
  perform public.touch_presence(); -- twice in a row is fine
  if (select count(*) from public.member_presence) <> 1 then
    raise exception 'FAIL: A should read exactly their own presence row';
  end if;
  begin
    insert into public.member_presence (user_id) values ('00000000-0000-4000-8000-0000000035b2');
    raise exception 'FAIL: a client must not write presence rows';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.member_presence set last_seen_at = now() - interval '9 days';
    raise exception 'FAIL: a client must not update presence directly';
  exception when insufficient_privilege then null;
  end;
  select * into r from public.team_presence('00000000-0000-4000-8000-0000000035f1')
  where user_id = '00000000-0000-4000-8000-0000000035a1';
  if not r.online or r.last_seen_day is distinct from (now() at time zone 'Asia/Tokyo')::date then
    raise exception 'FAIL: A should be online today: %', r;
  end if;
  select * into r from public.team_presence('00000000-0000-4000-8000-0000000035f1')
  where user_id = '00000000-0000-4000-8000-0000000035b2';
  if r.online or r.last_seen_day is not null then
    raise exception 'FAIL: B has never opened the app: %', r;
  end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000035b2","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.touch_presence();
  perform public.set_online_sharing(false);
  if (select share_online from public.member_presence) then
    raise exception 'FAIL: B''s sharing should be off';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000035a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  r record;
begin
  select * into r from public.team_presence('00000000-0000-4000-8000-0000000035f1')
  where user_id = '00000000-0000-4000-8000-0000000035b2';
  if r.online or r.last_seen_day is distinct from (now() at time zone 'Asia/Tokyo')::date then
    raise exception 'FAIL: B (sharing off) should show today, not online: %', r;
  end if;
end $$;
reset role;
update public.member_presence set last_seen_at = now() - interval '10 minutes'
where user_id = '00000000-0000-4000-8000-0000000035a1';
set local role authenticated;
do $$
begin
  if (select online from public.team_presence('00000000-0000-4000-8000-0000000035f1')
      where user_id = '00000000-0000-4000-8000-0000000035a1') then
    raise exception 'FAIL: 10 minutes without a ping is not online';
  end if;
  perform public.touch_presence();
  if not (select online from public.team_presence('00000000-0000-4000-8000-0000000035f1')
          where user_id = '00000000-0000-4000-8000-0000000035a1') then
    raise exception 'FAIL: a new ping should make A online again';
  end if;
end $$;
reset role;
update public.member_presence set last_seen_at = now() - interval '2 minutes'
where user_id = '00000000-0000-4000-8000-0000000035a1';
set local role authenticated;
do $$
begin
  if (select online from public.team_presence('00000000-0000-4000-8000-0000000035f1')
      where user_id = '00000000-0000-4000-8000-0000000035a1') then
    raise exception 'FAIL: 2 minutes without a ping is not online (0050)';
  end if;
end $$;
reset role;
update public.member_presence set last_seen_at = now() - interval '80 seconds'
where user_id = '00000000-0000-4000-8000-0000000035a1';
set local role authenticated;
do $$
begin
  if not (select online from public.team_presence('00000000-0000-4000-8000-0000000035f1')
          where user_id = '00000000-0000-4000-8000-0000000035a1') then
    raise exception 'FAIL: 80 seconds after a ping is still online (0050)';
  end if;
end $$;
reset role;
update public.member_presence set last_seen_at = now() - interval '30 seconds'
where user_id = '00000000-0000-4000-8000-0000000035a1';
set local role authenticated;
do $$
begin
  perform public.touch_presence();
  if (select last_seen_at from public.member_presence
      where user_id = '00000000-0000-4000-8000-0000000035a1') > now() - interval '25 seconds' then
    raise exception 'FAIL: a ping 30 seconds after the last write must not write again (0050)';
  end if;
end $$;
reset role;
update public.member_presence set last_seen_at = now() - interval '50 seconds'
where user_id = '00000000-0000-4000-8000-0000000035a1';
set local role authenticated;
do $$
begin
  perform public.touch_presence();
  if (select last_seen_at from public.member_presence
      where user_id = '00000000-0000-4000-8000-0000000035a1') < now() - interval '5 seconds' then
    raise exception 'FAIL: a ping 50 seconds after the last write must be written (0050)';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000035c3","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.team_presence('00000000-0000-4000-8000-0000000035f1')) then
    raise exception 'FAIL: a classmate in another team must not see F1''s presence';
  end if;
  if exists (select 1 from public.member_presence) then
    raise exception 'FAIL: C must not read anyone else''s presence row';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000035e5","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.team_presence('00000000-0000-4000-8000-0000000035f1')) then
    raise exception 'FAIL: an organizer must not see a team''s presence';
  end if;
end $$;
reset role;
set local role anon;
do $$
begin
  begin
    perform public.team_presence('00000000-0000-4000-8000-0000000035f1');
    raise exception 'FAIL: anon must not run team_presence';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.touch_presence();
    raise exception 'FAIL: anon must not run touch_presence';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.member_presence;
    raise exception 'FAIL: anon must not read member_presence';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
rollback to savepoint one_test;
select 'rls_team_away';
savepoint one_test;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000049a1', 'rls-test-wa@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000049b2', 'rls-test-wb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000049e5', 'rls-test-wo@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000049f6', 'rls-test-wx@andrew.ac.jp', 'authenticated', 'authenticated');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000049c1a5', 'RLS test class K', 'Test', 'test', '00000000-0000-4000-8000-0000000049e5');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000049a1', '00000000-0000-4000-8000-00000049c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000049b2', '00000000-0000-4000-8000-00000049c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000049f6', '00000000-0000-4000-8000-00000049c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000049e5', '00000000-0000-4000-8000-00000049c1a5', 'organizer')
on conflict (user_id, class_id) do nothing;
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000049f1', '00000000-0000-4000-8000-00000049c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000049f1', '00000000-0000-4000-8000-0000000049a1'),
  ('00000000-0000-4000-8000-0000000049f1', '00000000-0000-4000-8000-0000000049b2');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000049a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  today date := (now() at time zone 'Asia/Tokyo')::date;
begin
  perform public.set_away(today + 3);
  if (select away_until from public.member_presence
      where user_id = '00000000-0000-4000-8000-0000000049a1') is distinct from today + 3 then
    raise exception 'FAIL: A should read their own away day';
  end if;
  begin
    perform public.set_away(today - 1);
    raise exception 'FAIL: a past day must be refused';
  exception when check_violation then null;
  end;
  begin
    perform public.set_away(today + 31);
    raise exception 'FAIL: more than 30 days ahead must be refused';
  exception when check_violation then null;
  end;
  begin
    update public.member_presence set away_until = today + 20
    where user_id = '00000000-0000-4000-8000-0000000049a1';
    raise exception 'FAIL: a client must not write member_presence directly';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000049b2","role":"authenticated"}', true);
do $$
declare
  today date := (now() at time zone 'Asia/Tokyo')::date;
  n integer;
begin
  select count(*) into n from public.team_away('00000000-0000-4000-8000-0000000049f1');
  if n <> 1 then raise exception 'FAIL: B should see one teammate away, got %', n; end if;
  if not exists (select 1 from public.team_away('00000000-0000-4000-8000-0000000049f1')
                 where user_id = '00000000-0000-4000-8000-0000000049a1' and away_until = today + 3) then
    raise exception 'FAIL: B should see A away until the day A chose';
  end if;
  if exists (select 1 from public.member_presence where user_id = '00000000-0000-4000-8000-0000000049a1') then
    raise exception 'FAIL: B must not read A''s presence row';
  end if;
end $$;
do $$
declare
  u text;
begin
  foreach u in array array['00000000-0000-4000-8000-0000000049f6', '00000000-0000-4000-8000-0000000049e5'] loop
    perform set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', u), true);
    if exists (select 1 from public.team_away('00000000-0000-4000-8000-0000000049f1')) then
      raise exception 'FAIL: % must not see who is away in the team', u;
    end if;
  end loop;
end $$;
reset role;
update public.member_presence set away_until = (now() at time zone 'Asia/Tokyo')::date - 1
where user_id = '00000000-0000-4000-8000-0000000049a1';
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000049b2","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.team_away('00000000-0000-4000-8000-0000000049f1')) then
    raise exception 'FAIL: a break that ended yesterday must not show';
  end if;
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000049a1","role":"authenticated"}', true);
do $$
begin
  perform public.set_away((now() at time zone 'Asia/Tokyo')::date);
  perform public.set_away(null);
  if (select away_until from public.member_presence
      where user_id = '00000000-0000-4000-8000-0000000049a1') is not null then
    raise exception 'FAIL: set_away(null) should clear the break';
  end if;
end $$;
reset role;
set local role anon;
do $$
begin
  begin
    perform public.team_away('00000000-0000-4000-8000-0000000049f1');
    raise exception 'FAIL: anon must not run team_away';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.set_away(null);
    raise exception 'FAIL: anon must not run set_away';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
rollback to savepoint one_test;
select 'rls_team_join_code';
savepoint one_test;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000028a1', 'rls-test-ja@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000028c3', 'rls-test-jc@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000028d4', 'rls-test-jd@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000028e5', 'rls-test-jo@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000028f6', 'rls-test-jn@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000002811', 'rls-test-js1@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000002812', 'rls-test-js2@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000002813', 'rls-test-js3@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000028ee', 'rls-test-je@andrew.ac.jp', 'authenticated', 'authenticated');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000028c1a5', 'RLS test class K', 'Test', 'test',
   '00000000-0000-4000-8000-0000000028e5');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000028a1', '00000000-0000-4000-8000-00000028c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000028c3', '00000000-0000-4000-8000-00000028c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000028d4', '00000000-0000-4000-8000-00000028c1a5', 'student'),
  ('00000000-0000-4000-8000-000000002811', '00000000-0000-4000-8000-00000028c1a5', 'student'),
  ('00000000-0000-4000-8000-000000002812', '00000000-0000-4000-8000-00000028c1a5', 'student'),
  ('00000000-0000-4000-8000-000000002813', '00000000-0000-4000-8000-00000028c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000028ee', '00000000-0000-4000-8000-00000028c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000028e5', '00000000-0000-4000-8000-00000028c1a5', 'organizer');
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000028f1', '00000000-0000-4000-8000-00000028c1a5'),
  ('00000000-0000-4000-8000-0000000028f2', '00000000-0000-4000-8000-00000028c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000028f1', '00000000-0000-4000-8000-0000000028a1'),
  ('00000000-0000-4000-8000-0000000028f2', '00000000-0000-4000-8000-0000000028d4');
do $$
begin
  if (select count(*) from public.pod_join_codes
      where pod_id in ('00000000-0000-4000-8000-0000000028f1', '00000000-0000-4000-8000-0000000028f2')) <> 2 then
    raise exception 'FAIL: every new pod should get a join code';
  end if;
  if exists (select 1 from public.pod_join_codes where code !~ '^[A-HJKMNP-Z2-9]{8}$') then
    raise exception 'FAIL: a code is not 8 characters of the join alphabet';
  end if;
end $$;
select set_config('rls_test.f1_code',
  (select code from public.pod_join_codes where pod_id = '00000000-0000-4000-8000-0000000028f1'), true);
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000028a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  n integer;
begin
  select count(*) into n from public.pod_join_codes;
  if n <> 1 then raise exception 'FAIL: a member should read exactly their own pod''s code, got %', n; end if;
  begin
    insert into public.pod_join_codes (pod_id, code) values ('00000000-0000-4000-8000-0000000028f2', 'AAAAAAAA');
    raise exception 'FAIL: a client must not write codes';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.new_pod_join_code('00000000-0000-4000-8000-0000000028f2');
    raise exception 'FAIL: a non-member must not replace another pod''s code';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000028c3","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  r record;
  pod uuid;
begin
  if exists (select 1 from public.pod_join_codes) then
    raise exception 'FAIL: a classmate outside the pod must not read its code';
  end if;
  select * into r from public.pod_by_join_code(lower(current_setting('rls_test.f1_code')));
  if r.pod_id is distinct from '00000000-0000-4000-8000-0000000028f1' or r.member_count <> 1 or r.is_member or not r.in_class then
    raise exception 'FAIL: pod_by_join_code (lower case) gave %', r;
  end if;
  if exists (select 1 from public.pod_by_join_code('ZZZZZZZZ')) then
    raise exception 'FAIL: an unknown code must find nothing';
  end if;
  pod := public.join_pod_by_code(current_setting('rls_test.f1_code'));
  if pod is distinct from '00000000-0000-4000-8000-0000000028f1' then raise exception 'FAIL: join_pod_by_code returned %', pod; end if;
  perform public.join_pod_by_code(current_setting('rls_test.f1_code'));
  begin
    perform public.join_pod_by_code('ZZZZZZZZ');
    raise exception 'FAIL: an unknown code must be refused';
  exception when sqlstate 'SP015' then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000028f6","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  r record;
begin
  select * into r from public.pod_by_join_code(current_setting('rls_test.f1_code'));
  if r.in_class then raise exception 'FAIL: N is not in the class yet'; end if;
  perform public.join_pod_by_code(current_setting('rls_test.f1_code'));
end $$;
reset role;
do $$
begin
  if not exists (select 1 from public.class_memberships
                 where user_id = '00000000-0000-4000-8000-0000000028f6'
                   and class_id = '00000000-0000-4000-8000-00000028c1a5' and role = 'student') then
    raise exception 'FAIL: joining by team code should add the class membership as a student';
  end if;
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000028d4","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.join_pod_by_code(current_setting('rls_test.f1_code'));
  raise exception 'FAIL: a student already in a pod in this class must be refused';
exception when sqlstate 'SP002' then null;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000028e5","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.pod_join_codes) then
    raise exception 'FAIL: an organizer must not read pod codes';
  end if;
  perform public.join_pod_by_code(current_setting('rls_test.f1_code'));
  raise exception 'FAIL: an organizer must be refused';
exception when sqlstate 'SP003' then null;
end $$;
reset role;
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000028f1', '00000000-0000-4000-8000-000000002811'),
  ('00000000-0000-4000-8000-0000000028f1', '00000000-0000-4000-8000-000000002812'),
  ('00000000-0000-4000-8000-0000000028f1', '00000000-0000-4000-8000-000000002813');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000028ee","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.join_pod_by_code(current_setting('rls_test.f1_code'));
  raise exception 'FAIL: a full team (6) must refuse a new member';
exception when sqlstate 'SP014' then null;
end $$;
reset role;
set local role anon;
do $$
begin
  begin
    perform public.join_pod_by_code('ZZZZZZZZ');
    raise exception 'FAIL: anon must not run join_pod_by_code';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.pod_join_codes;
    raise exception 'FAIL: anon must not read pod_join_codes';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
rollback to savepoint one_test;
select 'rls_project_lifecycle';
savepoint one_test;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000033a1', 'rls-test-la@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000033b2', 'rls-test-lb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000033c3', 'rls-test-lc@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000033e5', 'rls-test-lo@andrew.ac.jp', 'authenticated', 'authenticated');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000033c1a5', 'RLS test class K', 'Test', 'test',
   '00000000-0000-4000-8000-0000000033e5');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000033a1', '00000000-0000-4000-8000-00000033c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000033b2', '00000000-0000-4000-8000-00000033c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000033c3', '00000000-0000-4000-8000-00000033c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000033e5', '00000000-0000-4000-8000-00000033c1a5', 'organizer');
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000033f1', '00000000-0000-4000-8000-00000033c1a5'),
  ('00000000-0000-4000-8000-0000000033f2', '00000000-0000-4000-8000-00000033c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000033f1', '00000000-0000-4000-8000-0000000033a1'),
  ('00000000-0000-4000-8000-0000000033f1', '00000000-0000-4000-8000-0000000033b2'),
  ('00000000-0000-4000-8000-0000000033f2', '00000000-0000-4000-8000-0000000033c3');
insert into public.projects (id, pairing_id, title, created_by) values
  ('00000000-0000-4000-8000-000000330001', '00000000-0000-4000-8000-0000000033f1', 'P1',
   '00000000-0000-4000-8000-0000000033a1');
insert into public.projects (id, pairing_id, title, created_by, start_date, checkin_every_days) values
  ('00000000-0000-4000-8000-000000330002', '00000000-0000-4000-8000-0000000033f2', 'R',
   '00000000-0000-4000-8000-0000000033c3', (now() at time zone 'Asia/Tokyo')::date - 3, 4);
insert into public.project_tasks (id, project_id, title, owner_id, metric, unit, target_amount, status) values
  ('00000000-0000-4000-8000-000000330101', '00000000-0000-4000-8000-000000330001', 'Slides',
   '00000000-0000-4000-8000-0000000033a1', 'count', 'slides', 10, 'doing');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000033c3","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    perform public.finish_project('00000000-0000-4000-8000-000000330001');
    raise exception 'FAIL: a non-member must not finish another team''s project';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000033a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    update public.projects set status = 'done', finished_at = now()
    where id = '00000000-0000-4000-8000-000000330001';
    raise exception 'FAIL: a client must not change status directly';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$
begin
  insert into public.task_progress (task_id, user_id, progress_value)
  values ('00000000-0000-4000-8000-000000330101', '00000000-0000-4000-8000-0000000033a1', 4);
  insert into public.projects (pairing_id, title, created_by)
  values ('00000000-0000-4000-8000-0000000033f1', 'P2 alongside', '00000000-0000-4000-8000-0000000033a1');
  if (select count(*) from public.projects
      where pairing_id = '00000000-0000-4000-8000-0000000033f1' and status = 'active') <> 2 then
    raise exception 'FAIL: a team should be able to have two active projects (0045)';
  end if;
  delete from public.projects
  where pairing_id = '00000000-0000-4000-8000-0000000033f1' and title = 'P2 alongside';
  perform public.finish_project('00000000-0000-4000-8000-000000330001');
  if not exists (select 1 from public.projects
                 where id = '00000000-0000-4000-8000-000000330001' and status = 'done' and finished_at is not null) then
    raise exception 'FAIL: finish_project should mark the project done';
  end if;
end $$;
do $$
declare
  n numeric;
begin
  begin
    insert into public.task_progress (task_id, user_id, progress_value)
    values ('00000000-0000-4000-8000-000000330101', '00000000-0000-4000-8000-0000000033a1', 1);
    raise exception 'FAIL: logging on a finished project must be refused';
  exception when sqlstate 'SP016' then null;
  end;
  begin
    update public.project_tasks set status = 'done' where id = '00000000-0000-4000-8000-000000330101';
    raise exception 'FAIL: editing a task of a finished project must be refused';
  exception when sqlstate 'SP016' then null;
  end;
  begin
    insert into public.project_tasks (project_id, title, metric)
    values ('00000000-0000-4000-8000-000000330001', 'late', 'status');
    raise exception 'FAIL: adding a task to a finished project must be refused';
  exception when sqlstate 'SP016' then null;
  end;
  begin
    perform public.submit_checkin('00000000-0000-4000-8000-000000330001', null);
    raise exception 'FAIL: checking in on a finished project must be refused';
  exception when sqlstate 'SP016' then null;
  end;
  begin
    perform public.create_meeting_poll('00000000-0000-4000-8000-000000330001', 'M', 30, null,
      array[now() + interval '2 days', now() + interval '3 days']);
    raise exception 'FAIL: a meeting poll on a finished project must be refused';
  exception when sqlstate 'SP016' then null;
  end;
  select total into n from public.project_task_totals('00000000-0000-4000-8000-000000330001')
  where task_id = '00000000-0000-4000-8000-000000330101';
  if n is distinct from 4 then raise exception 'FAIL: a finished project should keep its totals, got %', n; end if;
  insert into public.projects (pairing_id, title, created_by)
  values ('00000000-0000-4000-8000-0000000033f1', 'P2', '00000000-0000-4000-8000-0000000033a1');
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000033a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.leave_pod('00000000-0000-4000-8000-0000000033f1');
end $$;
reset role;
do $$
begin
  if exists (select 1 from public.project_tasks
             where id = '00000000-0000-4000-8000-000000330101' and owner_id is not null) then
    raise exception 'FAIL: leaving should unassign the leaver''s tasks, finished project or not';
  end if;
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000033e5","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  r record;
begin
  select * into r from public.class_team_summary('00000000-0000-4000-8000-00000033c1a5') where team_no = 1;
  if not r.has_project or r.task_count <> 0 then
    raise exception 'FAIL: the summary should show the active project P2, not the finished P1: %', r;
  end if;
end $$;
reset role;
do $$
declare
  n integer;
begin
  n := private.queue_checkin_reminders();
  if not exists (select 1 from public.push_events
                 where user_id = '00000000-0000-4000-8000-0000000033c3' and kind = 'checkin_due'
                   and project_id = '00000000-0000-4000-8000-000000330002') then
    raise exception 'FAIL: C should get a check-in day reminder for R';
  end if;
  if exists (select 1 from public.push_events
             where kind = 'checkin_due' and project_id = '00000000-0000-4000-8000-000000330001') then
    raise exception 'FAIL: a finished project must not queue reminders';
  end if;
  if private.queue_checkin_reminders() <> 0 then
    raise exception 'FAIL: the reminder must be queued once per round';
  end if;
  delete from public.push_events where kind = 'checkin_due'
    and user_id = '00000000-0000-4000-8000-0000000033c3';
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000033c3","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.submit_checkin('00000000-0000-4000-8000-000000330002', null);
end $$;
reset role;
do $$
begin
  perform private.queue_checkin_reminders();
  if exists (select 1 from public.push_events where kind = 'checkin_due'
             and user_id = '00000000-0000-4000-8000-0000000033c3') then
    raise exception 'FAIL: no reminder for someone who already checked in this round';
  end if;
end $$;
set local role anon;
do $$
begin
  perform public.finish_project('00000000-0000-4000-8000-000000330002');
  raise exception 'FAIL: anon must not run finish_project';
exception when insufficient_privilege then null;
end $$;
reset role;
rollback to savepoint one_test;
select 'rls_class_project_list';
savepoint one_test;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000029a1', 'rls-test-ka@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000029b2', 'rls-test-kb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000029e5', 'rls-test-ko@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000029f6', 'rls-test-kx@andrew.ac.jp', 'authenticated', 'authenticated');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000029c1a5', 'RLS test class K', 'Test', 'test',
   '00000000-0000-4000-8000-0000000029e5');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000029a1', '00000000-0000-4000-8000-00000029c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000029b2', '00000000-0000-4000-8000-00000029c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000029e5', '00000000-0000-4000-8000-00000029c1a5', 'organizer')
on conflict (user_id, class_id) do nothing;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000029a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.add_class_project('00000000-0000-4000-8000-00000029c1a5', 'X', null, 4, '[]');
  raise exception 'FAIL: a student must not add a class project';
exception when insufficient_privilege then null;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000029e5","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  cp1 uuid;
begin
  cp1 := public.add_class_project(
    '00000000-0000-4000-8000-00000029c1a5', '最終発表', ((now() at time zone 'Asia/Tokyo')::date + 30), 4,
    '[{"title":"発表原稿","metric":"characters","target":3000,"days_before":10},
      {"title":"スライド","metric":"count","unit":"枚","target":12,"days_before":5},
      {"title":"bad: count without unit","metric":"count","target":3},
      {"title":"リハーサル","metric":"status","days_before":2}]'::jsonb);
  perform set_config('rls_test.cp1', cp1::text, true);
  begin
    insert into public.class_projects (class_id, title) values ('00000000-0000-4000-8000-00000029c1a5', 'Y');
    raise exception 'FAIL: a client must not write class_projects directly';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000029a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  pod uuid;
  pr  record;
  n   integer;
begin
  if not exists (select 1 from public.class_projects where class_id = '00000000-0000-4000-8000-00000029c1a5') then
    raise exception 'FAIL: a student of the class should read the class projects';
  end if;
  pod := public.create_pod('00000000-0000-4000-8000-00000029c1a5');
  select * into pr from public.projects where pairing_id = pod;
  if pr.id is null or pr.title <> '最終発表' or pr.deadline is null
     or pr.class_project_id is distinct from current_setting('rls_test.cp1')::uuid then
    raise exception 'FAIL: a new team should start with the class project, got %', pr;
  end if;
  select count(*) into n from public.project_tasks where project_id = pr.id;
  if n <> 3 then raise exception 'FAIL: expected 3 tasks (the bad one skipped), got %', n; end if;
  if exists (select 1 from public.project_tasks where project_id = pr.id and (owner_id is not null or due is null)) then
    raise exception 'FAIL: class tasks start with no owner and a due date';
  end if;
  perform set_config('rls_test.pod', pod::text, true);
  begin
    insert into public.projects (pairing_id, title, created_by, class_project_id)
    values (pod, 'forged link', '00000000-0000-4000-8000-0000000029a1', current_setting('rls_test.cp1')::uuid);
    raise exception 'FAIL: a student must not set class_project_id';
  exception when insufficient_privilege or unique_violation then null;
  end;
  begin
    update public.projects set class_project_id = null where id = pr.id;
    raise exception 'FAIL: a student must not change class_project_id';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.update_class_project(current_setting('rls_test.cp1')::uuid, 'hacked', null, 4, '[]');
    raise exception 'FAIL: a student must not edit a class project';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.delete_class_project(current_setting('rls_test.cp1')::uuid);
    raise exception 'FAIL: a student must not remove a class project';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000029e5","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  cp2 uuid;
begin
  cp2 := public.add_class_project('00000000-0000-4000-8000-00000029c1a5', '中間レポート', null, 7,
    '[{"title":"下書き","metric":"characters","target":2000}]'::jsonb);
  perform set_config('rls_test.cp2', cp2::text, true);
  perform public.update_class_project(current_setting('rls_test.cp1')::uuid, '最終発表（改）', null, 5, '[]');
  if (select count(*) from public.class_projects where class_id = '00000000-0000-4000-8000-00000029c1a5') <> 2 then
    raise exception 'FAIL: the class should list two projects';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000029a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  pod uuid := current_setting('rls_test.pod')::uuid;
  p2  record;
begin
  if (select count(*) from public.projects where pairing_id = pod and status = 'active') <> 2 then
    raise exception 'FAIL: the team should have both class projects active';
  end if;
  select * into p2 from public.projects
  where pairing_id = pod and class_project_id = current_setting('rls_test.cp2')::uuid;
  if p2.id is null or p2.created_by is not null or p2.checkin_every_days <> 7 then
    raise exception 'FAIL: the second class project should be the team''s, with no creator: %', p2;
  end if;
  if (select count(*) from public.project_tasks where project_id = p2.id) <> 1 then
    raise exception 'FAIL: the second project should have its one task';
  end if;
  if not exists (select 1 from public.projects where pairing_id = pod and title = '最終発表') then
    raise exception 'FAIL: editing a class project must not rename the team''s copy';
  end if;
  perform public.finish_project(p2.id);
end $$;
reset role;
insert into public.pairing_members (pairing_id, user_id)
values (current_setting('rls_test.pod')::uuid, '00000000-0000-4000-8000-0000000029b2');
do $$
begin
  if (select count(*) from public.projects where pairing_id = current_setting('rls_test.pod')::uuid) <> 2 then
    raise exception 'FAIL: a second member must not start the class projects again';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000029e5","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  r record;
  n integer;
begin
  select count(*) into n from public.class_team_summary('00000000-0000-4000-8000-00000029c1a5');
  if n <> 1 then raise exception 'FAIL: expected 1 summary row (one active project), got %', n; end if;
  select * into r from public.class_team_summary('00000000-0000-4000-8000-00000029c1a5');
  if r.team_no <> 1 or not r.has_project or r.project_title <> '最終発表' or r.task_count <> 3 then
    raise exception 'FAIL: the summary row should be the active class project: %', r;
  end if;
  perform public.delete_class_project(current_setting('rls_test.cp2')::uuid);
  for i in 1..9 loop
    perform public.add_class_project('00000000-0000-4000-8000-00000029c1a5', 'extra ' || i, null, 4, '[]');
  end loop;
  begin
    perform public.add_class_project('00000000-0000-4000-8000-00000029c1a5', 'one too many', null, 4, '[]');
    raise exception 'FAIL: an 11th class project must be refused';
  exception when sqlstate 'SP020' then null;
  end;
  select count(*) into n from public.class_team_summary('00000000-0000-4000-8000-00000029c1a5');
  if n <> 10 then raise exception 'FAIL: expected 10 summary rows (1 + 9 new projects), got %', n; end if;
end $$;
reset role;
do $$
begin
  if not exists (select 1 from public.projects
                 where pairing_id = current_setting('rls_test.pod')::uuid
                   and title = '中間レポート' and class_project_id is null and status = 'done') then
    raise exception 'FAIL: removing a class project must leave the team''s copy, unlinked';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000029f6","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.class_projects) then
    raise exception 'FAIL: someone outside the class must not read its class projects';
  end if;
  if exists (select 1 from public.class_team_summary('00000000-0000-4000-8000-00000029c1a5')) then
    raise exception 'FAIL: someone outside the class must get no summary';
  end if;
end $$;
reset role;
set local role anon;
do $$
begin
  perform 1 from public.class_projects;
  raise exception 'FAIL: anon must not read class_projects';
exception when insufficient_privilege then null;
end $$;
reset role;
rollback to savepoint one_test;
select 'rls_organizer_tools';
savepoint one_test;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000036e5', 'rls-test-oo@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000036e6', 'rls-test-ox@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000003601', 'rls-test-os1@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000003602', 'rls-test-os2@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000003603', 'rls-test-os3@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000003604', 'rls-test-os4@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000003605', 'rls-test-os5@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000003606', 'rls-test-os6@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000003607', 'rls-test-os7@andrew.ac.jp', 'authenticated', 'authenticated');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000036c1a5', 'RLS test class K', 'Test', 'test', '00000000-0000-4000-8000-0000000036e5'),
  ('00000000-0000-4000-8000-00000036c1a6', 'RLS test class L', 'Test', 'test', '00000000-0000-4000-8000-0000000036e6');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000036e5', '00000000-0000-4000-8000-00000036c1a5', 'organizer'),
  ('00000000-0000-4000-8000-0000000036e6', '00000000-0000-4000-8000-00000036c1a6', 'organizer'),
  ('00000000-0000-4000-8000-000000003601', '00000000-0000-4000-8000-00000036c1a5', 'student'),
  ('00000000-0000-4000-8000-000000003602', '00000000-0000-4000-8000-00000036c1a5', 'student'),
  ('00000000-0000-4000-8000-000000003603', '00000000-0000-4000-8000-00000036c1a5', 'student'),
  ('00000000-0000-4000-8000-000000003604', '00000000-0000-4000-8000-00000036c1a5', 'student'),
  ('00000000-0000-4000-8000-000000003605', '00000000-0000-4000-8000-00000036c1a5', 'student'),
  ('00000000-0000-4000-8000-000000003606', '00000000-0000-4000-8000-00000036c1a5', 'student'),
  ('00000000-0000-4000-8000-000000003607', '00000000-0000-4000-8000-00000036c1a5', 'student');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000036e5","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  k constant uuid := '00000000-0000-4000-8000-00000036c1a5';
  s1 constant uuid := '00000000-0000-4000-8000-000000003601';
  s2 constant uuid := '00000000-0000-4000-8000-000000003602';
  s3 constant uuid := '00000000-0000-4000-8000-000000003603';
  t1 uuid;
  t2 uuid;
  made integer;
  n integer;
begin
  select count(*) into n from public.class_roster(k);
  if n <> 7 then raise exception 'FAIL: the roster should list the 7 students (not the organizer), got %', n; end if;
  if exists (select 1 from public.class_roster(k) where pod_id is not null) then
    raise exception 'FAIL: nobody has a team yet';
  end if;
  if exists (select 1 from public.class_roster(k) where display_name is null) then
    raise exception 'FAIL: the roster should carry display names';
  end if;
  begin
    perform public.organizer_create_team(k, 'Empty', '{}');
    raise exception 'FAIL: a team with nobody must be refused';
  exception when sqlstate 'SP017' then null;
  end;
  t1 := public.organizer_create_team(k, '  Team Sakura ', array[s1, s2]);
  if (select name from public.pairings where id = t1) <> 'Team Sakura' then
    raise exception 'FAIL: the team name should be trimmed and saved';
  end if;
  if (select count(*) from public.class_roster(k) where pod_id = t1) <> 2 then
    raise exception 'FAIL: S1 and S2 should be in the new team';
  end if;
  t2 := public.organizer_create_team(k, null, array[s3]);
  perform public.organizer_move_student(k, s2, t2);
  if (select pod_id from public.class_roster(k) where user_id = s2) is distinct from t2 then
    raise exception 'FAIL: S2 should now be in team 2';
  end if;
  perform public.organizer_move_student(k, s3, null);
  if (select pod_id from public.class_roster(k) where user_id = s3) is not null then
    raise exception 'FAIL: S3 should have no team now';
  end if;
  perform public.organizer_move_student(k, s2, t1);
  if exists (select 1 from public.pairings where id = t2) then
    raise exception 'FAIL: an emptied team should be removed';
  end if;
  perform public.rename_team(t1, 'Sakura 2');
  begin
    perform public.organizer_auto_split(k, 7);
    raise exception 'FAIL: a team size of 7 must be refused';
  exception when sqlstate 'SP017' then null;
  end;
  made := public.organizer_auto_split(k, 2);
  if made <> 3 then raise exception 'FAIL: 5 students in teams of 2 should make 3 teams, got %', made; end if;
  if exists (select 1 from public.class_roster(k) where pod_id is null) then
    raise exception 'FAIL: everyone should have a team after auto-split';
  end if;
  if exists (select 1 from public.pairing_members pm join public.pairings p on p.id = pm.pairing_id
             where p.class_id = k group by pm.pairing_id having count(*) > 2) then
    raise exception 'FAIL: auto-split made a team bigger than 2';
  end if;
  if public.organizer_auto_split(k, 3) <> 0 then
    raise exception 'FAIL: with nobody waiting, auto-split makes no teams';
  end if;
  perform public.post_class_announcement(k, '  来週は中間発表です。 ');
  if (select body from public.class_announcements where class_id = k) <> '来週は中間発表です。' then
    raise exception 'FAIL: the announcement should be saved trimmed';
  end if;
  begin
    insert into public.class_announcements (class_id, body) values (k, 'direct');
    raise exception 'FAIL: a client must not insert announcements directly';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$
declare
  k constant uuid := '00000000-0000-4000-8000-00000036c1a5';
  t1 uuid := (select pod_id from public.class_roster('00000000-0000-4000-8000-00000036c1a5')
              where user_id = '00000000-0000-4000-8000-000000003601');
begin
  perform public.organizer_move_student(k, '00000000-0000-4000-8000-000000003603', t1);
  perform public.organizer_move_student(k, '00000000-0000-4000-8000-000000003604', t1);
  perform public.organizer_move_student(k, '00000000-0000-4000-8000-000000003605', t1);
  perform public.organizer_move_student(k, '00000000-0000-4000-8000-000000003606', t1);
  begin
    perform public.organizer_move_student(k, '00000000-0000-4000-8000-000000003607', t1);
    raise exception 'FAIL: a 7th member must be refused';
  exception when sqlstate 'SP014' then null;
  end;
  perform set_config('rls_test.t1', t1::text, true);
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000003601","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  k constant uuid := '00000000-0000-4000-8000-00000036c1a5';
begin
  if exists (select 1 from public.class_roster(k)) then
    raise exception 'FAIL: a student must not get the roster';
  end if;
  begin
    perform public.organizer_move_student(k, '00000000-0000-4000-8000-000000003602', null);
    raise exception 'FAIL: a student must not move others';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.organizer_auto_split(k, 2);
    raise exception 'FAIL: a student must not auto-split';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.post_class_announcement(k, 'hi');
    raise exception 'FAIL: a student must not post announcements';
  exception when insufficient_privilege then null;
  end;
  perform public.rename_team(current_setting('rls_test.t1')::uuid, 'Our team');
  if (select count(*) from public.class_announcements where class_id = k) <> 1 then
    raise exception 'FAIL: a student should read the class announcement';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000003607","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.rename_team(current_setting('rls_test.t1')::uuid, 'Hijacked');
  raise exception 'FAIL: a student outside the team must not rename it';
exception when insufficient_privilege then null;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000036e6","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  k constant uuid := '00000000-0000-4000-8000-00000036c1a5';
begin
  if exists (select 1 from public.class_roster(k)) then
    raise exception 'FAIL: another class''s organizer must not get the roster';
  end if;
  if exists (select 1 from public.class_announcements where class_id = k) then
    raise exception 'FAIL: another class''s organizer must not read K''s announcements';
  end if;
  begin
    perform public.organizer_create_team(k, 'x', array['00000000-0000-4000-8000-000000003607'::uuid]);
    raise exception 'FAIL: another class''s organizer must not make teams in K';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.delete_class_announcement((select id from public.class_announcements limit 1));
    raise exception 'FAIL: X deleted an announcement';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role anon;
do $$
begin
  begin
    perform public.class_roster('00000000-0000-4000-8000-00000036c1a5');
    raise exception 'FAIL: anon must not run class_roster';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.class_announcements;
    raise exception 'FAIL: anon must not read announcements';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
rollback to savepoint one_test;
select 'dry run passed: 0060 with 10 tests' as result;
rollback;
