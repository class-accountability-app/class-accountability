-- =============================================================================
-- rls_leave_pod_delete_account.sql — tests for 0016 and 0017 (leave_pod, delete_my_account)
-- =============================================================================
-- ONE transaction that ends in ROLLBACK: it creates throwaway users, classes,
-- pods, a project with work in it, nudges and invitations, impersonates each
-- user the way PostgREST does (role + JWT claims), and checks what the two
-- functions do. Nothing it writes survives.
--
-- A failed check raises "FAIL: ..." and aborts; the whole run is rolled back.
-- Success is the final row: result = 'all RLS tests passed'.
--
-- Cast (all emails are @andrew.ac.jp, so the signup trigger accepts them):
--   A, B — students in class K, together in pod P1
--   C, D, E — students in K; A invites C, B invites D, E asks to join P1
--   O  — organizer of K3, which has a student (D)
--   O2 — organizer of K4, which has no students
--
-- How to run: see "RLS tests" in CLAUDE.md.
-- =============================================================================

begin;

-- --- Setup (as the table owner, so RLS doesn't apply) ------------------------

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000003a1', 'rls-test-leave-a@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000003b2', 'rls-test-leave-b@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000003c3', 'rls-test-leave-c@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000003d4', 'rls-test-leave-d@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000003e5', 'rls-test-leave-e@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000003f6', 'rls-test-leave-o@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000000307', 'rls-test-leave-o2@andrew.ac.jp', 'authenticated', 'authenticated');

-- Owner inserts add no organizer (auth.uid() is null here, see 0015).
insert into public.classes (id, name, university, term) values
  ('00000000-0000-4000-8000-00000000c301', 'RLS test class K', 'Test', 'test'),
  ('00000000-0000-4000-8000-00000000c302', 'RLS test class K2', 'Test', 'test'),
  ('00000000-0000-4000-8000-00000000c303', 'RLS test class K3', 'Test', 'test'),
  ('00000000-0000-4000-8000-00000000c304', 'RLS test class K4', 'Test', 'test');

insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000003a1', '00000000-0000-4000-8000-00000000c301', 'student'),
  ('00000000-0000-4000-8000-0000000003b2', '00000000-0000-4000-8000-00000000c301', 'student'),
  ('00000000-0000-4000-8000-0000000003c3', '00000000-0000-4000-8000-00000000c301', 'student'),
  ('00000000-0000-4000-8000-0000000003d4', '00000000-0000-4000-8000-00000000c301', 'student'),
  ('00000000-0000-4000-8000-0000000003e5', '00000000-0000-4000-8000-00000000c301', 'student'),
  ('00000000-0000-4000-8000-0000000003b2', '00000000-0000-4000-8000-00000000c302', 'student'),
  ('00000000-0000-4000-8000-0000000003f6', '00000000-0000-4000-8000-00000000c303', 'organizer'),
  ('00000000-0000-4000-8000-0000000003d4', '00000000-0000-4000-8000-00000000c303', 'student'),
  ('00000000-0000-4000-8000-000000000307', '00000000-0000-4000-8000-00000000c304', 'organizer');

-- P1 in K: A and B.
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-000000003d01', '00000000-0000-4000-8000-00000000c301');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-000000003d01', '00000000-0000-4000-8000-0000000003a1'),
  ('00000000-0000-4000-8000-000000003d01', '00000000-0000-4000-8000-0000000003b2');

insert into public.pod_invitations (pod_id, class_id, inviter_id, invitee_id, kind) values
  -- A invites C, B invites D, E asks to join.
  ('00000000-0000-4000-8000-000000003d01', '00000000-0000-4000-8000-00000000c301',
   '00000000-0000-4000-8000-0000000003a1', '00000000-0000-4000-8000-0000000003c3', 'invite'),
  ('00000000-0000-4000-8000-000000003d01', '00000000-0000-4000-8000-00000000c301',
   '00000000-0000-4000-8000-0000000003b2', '00000000-0000-4000-8000-0000000003d4', 'invite'),
  ('00000000-0000-4000-8000-000000003d01', '00000000-0000-4000-8000-00000000c301',
   '00000000-0000-4000-8000-0000000003e5', '00000000-0000-4000-8000-0000000003e5', 'request');

insert into public.nudges (from_user_id, to_user_id, pairing_id, type) values
  ('00000000-0000-4000-8000-0000000003a1', '00000000-0000-4000-8000-0000000003b2',
   '00000000-0000-4000-8000-000000003d01', 'reaction'),
  ('00000000-0000-4000-8000-0000000003b2', '00000000-0000-4000-8000-0000000003a1',
   '00000000-0000-4000-8000-000000003d01', 'reaction');


-- =============================================================================
-- Logged out: neither function can be called
-- =============================================================================

select set_config('request.jwt.claims', '', true);
set local role anon;

do $$
begin
  begin
    perform public.leave_pod('00000000-0000-4000-8000-000000003d01');
    raise exception 'FAIL: anon called leave_pod';
  exception when insufficient_privilege then null;
  end;

  begin
    perform public.delete_my_account();
    raise exception 'FAIL: anon called delete_my_account';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;


-- =============================================================================
-- As C (in the class, not in P1): can't leave a pod they aren't in
-- =============================================================================

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000003c3","role":"authenticated"}', true);
set local role authenticated;

do $$
begin
  begin
    perform public.leave_pod('00000000-0000-4000-8000-000000003d01');
    raise exception 'FAIL: a non-member left P1';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;

do $$
begin
  if (select count(*) from public.pairing_members
      where pairing_id = '00000000-0000-4000-8000-000000003d01') <> 2 then
    raise exception 'FAIL: a non-member''s leave_pod changed P1';
  end if;
end $$;


-- =============================================================================
-- As A: leaves P1; then starts a pod of their own and leaves that too
-- =============================================================================

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000003a1","role":"authenticated"}', true);
set local role authenticated;

do $$
declare
  k constant uuid := '00000000-0000-4000-8000-00000000c301';
  p1 constant uuid := '00000000-0000-4000-8000-000000003d01';
  p2 uuid;
begin
  perform public.leave_pod(p1);

  -- Leaving twice: not a member any more.
  begin
    perform public.leave_pod(p1);
    raise exception 'FAIL: A left P1 twice';
  exception when insufficient_privilege then null;
  end;

  -- Free to start a new pod in the class now...
  p2 := public.create_pod(k);

  -- ...and the one-pod rule still holds.
  begin
    perform public.create_pod(k);
    raise exception 'FAIL: A started a second pod in K';
  exception when sqlstate 'SP002' then null;
  end;

  -- The last one out: P2 disappears.
  perform public.leave_pod(p2);
  if exists (select 1 from public.pairings where id = p2) then
    raise exception 'FAIL: an empty pod was not removed';
  end if;
end $$;

reset role;

do $$
declare
  p1 constant uuid := '00000000-0000-4000-8000-000000003d01';
  a constant uuid := '00000000-0000-4000-8000-0000000003a1';
  b constant uuid := '00000000-0000-4000-8000-0000000003b2';
begin
  if exists (select 1 from public.pairing_members where pairing_id = p1 and user_id = a) then
    raise exception 'FAIL: A is still in P1';
  end if;
  if not exists (select 1 from public.pairing_members where pairing_id = p1 and user_id = b) then
    raise exception 'FAIL: leave_pod removed someone else''s row';
  end if;
  if exists (select 1 from public.pod_invitations where pod_id = p1 and inviter_id = a) then
    raise exception 'FAIL: A''s pending invite for P1 was not cancelled';
  end if;
  if (select count(*) from public.pod_invitations where pod_id = p1 and status = 'pending') <> 2 then
    raise exception 'FAIL: B''s invite or E''s request was touched when A left';
  end if;
  if (select count(*) from public.nudges where pairing_id = p1) <> 2 then
    raise exception 'FAIL: nudges in a pod that still has members were deleted';
  end if;
  if (select count(*) from public.pairings
      where class_id = '00000000-0000-4000-8000-00000000c301') <> 1 then
    raise exception 'FAIL: expected only P1 left in K';
  end if;
end $$;


-- =============================================================================
-- As B: the last one out of P1; it goes, with its invitations and nudges
-- =============================================================================

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000003b2","role":"authenticated"}', true);
set local role authenticated;

select public.leave_pod('00000000-0000-4000-8000-000000003d01');

reset role;

do $$
declare
  p1 constant uuid := '00000000-0000-4000-8000-000000003d01';
begin
  if exists (select 1 from public.pairings where id = p1) then
    raise exception 'FAIL: P1 was not removed when empty';
  end if;
  if exists (select 1 from public.pod_invitations where pod_id = p1) then
    raise exception 'FAIL: invitations of a removed pod survived';
  end if;
  if exists (select 1 from public.nudges where pairing_id = p1) then
    raise exception 'FAIL: nudges of a removed pod survived';
  end if;
end $$;


-- --- Setup for account deletion ---------------------------------------------
-- P3 in K: B and C. P4 in K2: B alone. P3 has a project that B started, with one
-- task each; B has a row in the tables that hold something about a student.
-- B invites D to P3; E asks to join P3; nudges B↔C.

insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-000000003d03', '00000000-0000-4000-8000-00000000c301'),
  ('00000000-0000-4000-8000-000000003d04', '00000000-0000-4000-8000-00000000c302');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-000000003d03', '00000000-0000-4000-8000-0000000003b2'),
  ('00000000-0000-4000-8000-000000003d03', '00000000-0000-4000-8000-0000000003c3'),
  ('00000000-0000-4000-8000-000000003d04', '00000000-0000-4000-8000-0000000003b2');

insert into public.projects (id, pairing_id, title, created_by) values
  ('00000000-0000-4000-8000-000000003e00', '00000000-0000-4000-8000-000000003d03', 'Group talk',
   '00000000-0000-4000-8000-0000000003b2');

insert into public.project_tasks (id, project_id, title, owner_id, metric, unit, target_amount, input_mode) values
  ('00000000-0000-4000-8000-000000003e02', '00000000-0000-4000-8000-000000003e00', 'B script',
   '00000000-0000-4000-8000-0000000003b2', 'characters', null, 1000, 'document'),
  ('00000000-0000-4000-8000-000000003e03', '00000000-0000-4000-8000-000000003e00', 'C slides',
   '00000000-0000-4000-8000-0000000003c3', 'count', 'slides', 10, 'manual');

insert into public.task_progress (id, user_id, task_id, progress_value, source) values
  ('00000000-0000-4000-8000-000000003f02', '00000000-0000-4000-8000-0000000003b2',
   '00000000-0000-4000-8000-000000003e02', 120, 'document'),
  ('00000000-0000-4000-8000-000000003f03', '00000000-0000-4000-8000-0000000003c3',
   '00000000-0000-4000-8000-000000003e03', 1, 'manual');

insert into public.task_documents (task_id, user_id, content, char_count) values
  ('00000000-0000-4000-8000-000000003e02', '00000000-0000-4000-8000-0000000003b2',
   '{"type":"doc","content":[]}', 120);
insert into public.task_document_versions (task_id, user_id, content, char_count, reason) values
  ('00000000-0000-4000-8000-000000003e02', '00000000-0000-4000-8000-0000000003b2',
   '{"type":"doc","content":[]}', 120, 'autosave');

insert into public.project_checkins (project_id, user_id, round_start, snapshot, note) values
  ('00000000-0000-4000-8000-000000003e00', '00000000-0000-4000-8000-0000000003b2', current_date, '[]', 'B shares'),
  ('00000000-0000-4000-8000-000000003e00', '00000000-0000-4000-8000-0000000003c3', current_date, '[]', 'C shares');

insert into public.project_links (project_id, title, url, added_by) values
  ('00000000-0000-4000-8000-000000003e00', 'Shared notes', 'https://example.com/notes',
   '00000000-0000-4000-8000-0000000003b2');

insert into public.meeting_polls (id, project_id, title, duration_minutes, created_by) values
  ('00000000-0000-4000-8000-000000003b01', '00000000-0000-4000-8000-000000003e00', 'Rehearsal', 60,
   '00000000-0000-4000-8000-0000000003b2');
insert into public.meeting_poll_options (id, poll_id, starts_at) values
  ('00000000-0000-4000-8000-000000003b02', '00000000-0000-4000-8000-000000003b01', now() + interval '3 days');
insert into public.meeting_poll_votes (option_id, user_id, answer) values
  ('00000000-0000-4000-8000-000000003b02', '00000000-0000-4000-8000-0000000003b2', 'yes'),
  ('00000000-0000-4000-8000-000000003b02', '00000000-0000-4000-8000-0000000003c3', 'maybe');

insert into public.member_presence (user_id, last_seen_at) values
  ('00000000-0000-4000-8000-0000000003b2', now());
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, locale) values
  ('00000000-0000-4000-8000-0000000003b2', 'https://fcm.googleapis.com/fcm/send/rls-test-leave-b',
   'B' || repeat('A', 86), repeat('A', 22), 'ja');
insert into public.calendar_feeds (user_id, token_hash, locale) values
  ('00000000-0000-4000-8000-0000000003b2', encode(sha256('rls-test-leave-b'), 'hex'), 'ja');
insert into private.google_credentials (user_id, refresh_token_enc) values
  ('00000000-0000-4000-8000-0000000003b2', 'ciphertext-b');

insert into public.pod_invitations (pod_id, class_id, inviter_id, invitee_id, kind) values
  ('00000000-0000-4000-8000-000000003d03', '00000000-0000-4000-8000-00000000c301',
   '00000000-0000-4000-8000-0000000003b2', '00000000-0000-4000-8000-0000000003d4', 'invite'),
  ('00000000-0000-4000-8000-000000003d03', '00000000-0000-4000-8000-00000000c301',
   '00000000-0000-4000-8000-0000000003e5', '00000000-0000-4000-8000-0000000003e5', 'request');

-- Supabase Auth's login state, with no FK to auth.users (0017): one row for
-- B, who deletes their account below, and one for A, who doesn't.
insert into auth.flow_state (id, user_id, provider_type, authentication_method) values
  ('00000000-0000-4000-8000-000000003a01', '00000000-0000-4000-8000-0000000003b2', 'email', 'otp'),
  ('00000000-0000-4000-8000-000000003a02', '00000000-0000-4000-8000-0000000003a1', 'email', 'otp');

insert into public.nudges (from_user_id, to_user_id, pairing_id, type) values
  ('00000000-0000-4000-8000-0000000003b2', '00000000-0000-4000-8000-0000000003c3',
   '00000000-0000-4000-8000-000000003d03', 'reaction'),
  ('00000000-0000-4000-8000-0000000003c3', '00000000-0000-4000-8000-0000000003b2',
   '00000000-0000-4000-8000-000000003d03', 'reaction');


-- =============================================================================
-- As O (organizer of K3, which has a student): refused, nothing deleted
-- =============================================================================

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000003f6","role":"authenticated"}', true);
set local role authenticated;

do $$
begin
  begin
    perform public.delete_my_account();
    raise exception 'FAIL: an organizer with students deleted their account';
  exception when sqlstate 'SP004' then null;
  end;
end $$;

reset role;

do $$
begin
  if not exists (select 1 from auth.users where id = '00000000-0000-4000-8000-0000000003f6')
     or not exists (select 1 from public.classes where id = '00000000-0000-4000-8000-00000000c303') then
    raise exception 'FAIL: a refused delete_my_account still deleted something';
  end if;
end $$;


-- =============================================================================
-- As O2 (organizer of K4, no students): the account and K4 go
-- =============================================================================

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000000307","role":"authenticated"}', true);
set local role authenticated;

select public.delete_my_account();

reset role;

do $$
begin
  if exists (select 1 from auth.users where id = '00000000-0000-4000-8000-000000000307') then
    raise exception 'FAIL: O2''s account was not deleted';
  end if;
  if exists (select 1 from public.classes where id = '00000000-0000-4000-8000-00000000c304') then
    raise exception 'FAIL: O2''s class without students was left behind';
  end if;
end $$;


-- =============================================================================
-- As B: deletes their account; only B's rows go
-- =============================================================================

create temp table before_others on commit drop as
select
  (select count(*) from auth.users where email like 'rls-test-leave-%' and email <> 'rls-test-leave-b@andrew.ac.jp') as users,
  (select count(*) from public.project_tasks
     where project_id = '00000000-0000-4000-8000-000000003e00') as tasks,
  (select count(*) from public.task_progress where user_id <> '00000000-0000-4000-8000-0000000003b2'
     and user_id::text like '00000000-0000-4000-8000-0000000003%') as logs,
  (select count(*) from public.class_memberships where user_id <> '00000000-0000-4000-8000-0000000003b2'
     and user_id::text like '00000000-0000-4000-8000-0000000003%') as memberships;

select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000003b2","role":"authenticated"}', true);
set local role authenticated;

select public.delete_my_account();

reset role;

do $$
declare
  b constant uuid := '00000000-0000-4000-8000-0000000003b2';
  c constant uuid := '00000000-0000-4000-8000-0000000003c3';
  e constant uuid := '00000000-0000-4000-8000-0000000003e5';
  p3 constant uuid := '00000000-0000-4000-8000-000000003d03';
  p4 constant uuid := '00000000-0000-4000-8000-000000003d04';
  left_over int;
  r record;
begin
  -- Nothing of B's is left anywhere: B's id is in no id column of any table of
  -- ours. A table added later is covered too, also one without a foreign key.
  for r in
    select att.attrelid::regclass as tbl, att.attname as col
    from pg_attribute att
    join pg_class cl on cl.oid = att.attrelid
    join pg_namespace ns on ns.oid = cl.relnamespace
    where cl.relkind = 'r' and ns.nspname in ('public', 'private')
      and att.atttypid = 'uuid'::regtype and att.attnum > 0 and not att.attisdropped
  loop
    execute format('select count(*) from %s where %I = $1', r.tbl, r.col) into left_over using b;
    if left_over <> 0 then
      raise exception 'FAIL: % row(s) of B survived in %.%', left_over, r.tbl, r.col;
    end if;
  end loop;

  -- Named one by one too, with Supabase's own tables.
  select (select count(*) from auth.users where id = b)
       + (select count(*) from auth.identities where user_id = b)
       + (select count(*) from auth.sessions where user_id = b)
       + (select count(*) from auth.flow_state where user_id = b)
       + (select count(*) from public.profiles where id = b)
       + (select count(*) from public.class_memberships where user_id = b)
       + (select count(*) from public.pairing_members where user_id = b)
       + (select count(*) from public.project_tasks where owner_id = b)
       + (select count(*) from public.task_progress where user_id = b)
       + (select count(*) from public.task_documents where user_id = b)
       + (select count(*) from public.task_document_versions where user_id = b)
       + (select count(*) from public.project_checkins where user_id = b)
       + (select count(*) from public.meeting_poll_votes where user_id = b)
       + (select count(*) from public.member_presence where user_id = b)
       + (select count(*) from public.push_subscriptions where user_id = b)
       + (select count(*) from public.calendar_feeds where user_id = b)
       + (select count(*) from private.google_credentials where user_id = b)
       + (select count(*) from public.nudges where from_user_id = b or to_user_id = b)
       + (select count(*) from public.pod_invitations where inviter_id = b or invitee_id = b)
    into left_over;
  if left_over <> 0 then
    raise exception 'FAIL: % row(s) of B survived delete_my_account', left_over;
  end if;

  -- What the settings page says stays with the team stays, without B on it: the
  -- project B started, B's task (nobody's now), the poll and the link.
  if (select count(*) from public.projects
      where id = '00000000-0000-4000-8000-000000003e00' and created_by is null) <> 1
     or (select count(*) from public.project_tasks
         where id = '00000000-0000-4000-8000-000000003e02' and owner_id is null) <> 1
     or (select count(*) from public.meeting_polls
         where id = '00000000-0000-4000-8000-000000003b01' and created_by is null) <> 1
     or (select count(*) from public.project_links
         where project_id = '00000000-0000-4000-8000-000000003e00' and added_by is null) <> 1 then
    raise exception 'FAIL: the team lost its project, task, poll or link, or it still names B';
  end if;

  -- Everyone else is intact.
  if (select count(*) from auth.users where email like 'rls-test-leave-%') <> (select users from before_others) then
    raise exception 'FAIL: delete_my_account deleted another user';
  end if;
  if (select count(*) from public.project_tasks where project_id = '00000000-0000-4000-8000-000000003e00')
       <> (select tasks from before_others)
     or (select count(*) from public.task_progress where user_id::text like '00000000-0000-4000-8000-0000000003%')
       <> (select logs from before_others)
     or (select count(*) from public.class_memberships where user_id::text like '00000000-0000-4000-8000-0000000003%')
       <> (select memberships from before_others) then
    raise exception 'FAIL: the team''s tasks, or others'' progress or memberships, changed';
  end if;
  if (select owner_id from public.project_tasks where id = '00000000-0000-4000-8000-000000003e03') is distinct from c
     or not exists (select 1 from public.project_checkins where user_id = c)
     or not exists (select 1 from public.meeting_poll_votes where user_id = c) then
    raise exception 'FAIL: C lost their task, check-in or vote';
  end if;
  if exists (select 1 from auth.flow_state where id = '00000000-0000-4000-8000-000000003a01') then
    raise exception 'FAIL: B''s auth.flow_state row survived (0017)';
  end if;
  if not exists (select 1 from auth.flow_state where id = '00000000-0000-4000-8000-000000003a02') then
    raise exception 'FAIL: delete_my_account deleted another user''s auth.flow_state row';
  end if;

  -- P3 keeps C and E's request; P4 (B alone) is gone.
  if not exists (select 1 from public.pairing_members where pairing_id = p3 and user_id = c) then
    raise exception 'FAIL: C lost their pod';
  end if;
  if not exists (select 1 from public.pod_invitations
                 where pod_id = p3 and invitee_id = e and status = 'pending') then
    raise exception 'FAIL: E''s request to P3 was deleted';
  end if;
  if exists (select 1 from public.pairings where id = p4) then
    raise exception 'FAIL: the pod B was alone in was left behind';
  end if;
end $$;


-- =============================================================================
-- Grants: authenticated may call both, anon neither
-- =============================================================================

do $$
begin
  if has_function_privilege('anon', 'public.leave_pod(uuid)', 'execute')
     or has_function_privilege('anon', 'public.delete_my_account()', 'execute') then
    raise exception 'FAIL: anon can execute a 0016 function';
  end if;
  if not has_function_privilege('authenticated', 'public.leave_pod(uuid)', 'execute')
     or not has_function_privilege('authenticated', 'public.delete_my_account()', 'execute') then
    raise exception 'FAIL: authenticated can''t execute a 0016 function';
  end if;
end $$;

select 'all RLS tests passed' as result;

rollback;
