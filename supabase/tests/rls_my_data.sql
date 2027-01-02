-- =============================================================================
-- rls_my_data.sql — tests for 0067 (a copy of my own data)
-- =============================================================================
-- ONE transaction that ends in ROLLBACK, like the other files here.
-- Success is the final row: result = 'all RLS tests passed'.
--
-- Cast (all @andrew.ac.jp): A and B were teammates in team F, and A has left
-- it since; O is the class's organizer. Everything of A's says MINE, everything
-- of B's says THEIRS, so a leak shows as a word.
-- =============================================================================

begin;

-- Every column that points at a person, so a new table can't be forgotten.
-- When this fails: add the data to my_data() (or say in 0067's successor why
-- it stays out), then add the column here.
do $$
declare
  missing text;
begin
  select string_agg(c.conrelid::regclass || '.' || a.attname, ', ') into missing
  from pg_constraint c
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
  join pg_class r on r.oid = c.conrelid
  join pg_namespace n on n.oid = r.relnamespace
  where c.contype = 'f' and n.nspname in ('public', 'private')
    and c.confrelid in ('public.profiles'::regclass, 'auth.users'::regclass)
    and (n.nspname || '.' || r.relname || '.' || a.attname) <> all (array[
      -- in the copy
      'public.profiles.id', 'public.class_memberships.user_id', 'public.pairing_members.user_id',
      'public.pod_invitations.inviter_id', 'public.pod_invitations.invitee_id', 'public.projects.created_by',
      'public.project_tasks.owner_id', 'public.task_sources.linked_by', 'public.task_progress.user_id',
      'public.project_checkins.user_id', 'public.task_documents.user_id', 'public.meeting_polls.created_by',
      'public.meeting_poll_votes.user_id', 'public.project_links.added_by', 'public.nudges.from_user_id',
      'public.nudges.to_user_id', 'public.member_presence.user_id', 'public.calendar_feeds.user_id',
      'public.push_subscriptions.user_id', 'public.class_announcements.created_by', 'public.class_plans.organizer_id',
      'private.google_credentials.user_id', 'private.research_excluded_users.user_id',
      'private.organizer_licenses.user_id', 'private.payments.organizer_id',
      -- left out on purpose: the classes list shows it (role), the team's shared
      -- notes, who fixed or called off its meetings (0076) and who gave a
      -- teammate their task (0077), and records that only run the app (so is private.team_changes, 0075, which hangs on the
      -- class membership and goes once it is read)
      'public.classes.created_by', 'public.meeting_notes.updated_by', 'public.meeting_polls.decided_by',
      'public.project_tasks.given_by', 'public.push_events.user_id', 'private.google_sync_requests.user_id',
      'private.daily_use.user_id'
    ]);
  if missing is not null then raise exception 'FAIL: my_data() says nothing about %', missing; end if;
end $$;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000067a1', 'rls-test-da@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000067b2', 'rls-test-db@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000067e5', 'rls-test-do@andrew.ac.jp', 'authenticated', 'authenticated');
update public.profiles set display_name = 'MINE-NAME' where id = '00000000-0000-4000-8000-0000000067a1';
update public.profiles set display_name = 'THEIRS-NAME' where id = '00000000-0000-4000-8000-0000000067b2';
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000067c1a5', 'RLS test class M', 'Test', 'test', '00000000-0000-4000-8000-0000000067e5');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000067a1', '00000000-0000-4000-8000-00000067c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000067b2', '00000000-0000-4000-8000-00000067c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000067e5', '00000000-0000-4000-8000-00000067c1a5', 'organizer')
on conflict (user_id, class_id) do nothing;
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000067f1', '00000000-0000-4000-8000-00000067c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000067f1', '00000000-0000-4000-8000-0000000067a1'),
  ('00000000-0000-4000-8000-0000000067f1', '00000000-0000-4000-8000-0000000067b2');
insert into public.projects (id, pairing_id, title, start_date, deadline, checkin_every_days)
select '00000000-0000-4000-8000-000000670001', '00000000-0000-4000-8000-0000000067f1', 'J', d.today - 2, d.today + 10, 4
from (select (now() at time zone 'Asia/Tokyo')::date as today) d;
insert into public.project_tasks (id, project_id, title, owner_id, metric, unit, status) values
  ('00000000-0000-4000-8000-000000670101', '00000000-0000-4000-8000-000000670001', 'MINE-TASK', '00000000-0000-4000-8000-0000000067a1', 'count', 'p', 'doing'),
  ('00000000-0000-4000-8000-000000670102', '00000000-0000-4000-8000-000000670001', 'THEIRS-TASK', '00000000-0000-4000-8000-0000000067b2', 'count', 'p', 'doing');
insert into public.project_tasks (id, project_id, title, owner_id, metric, input_mode, source) values
  ('00000000-0000-4000-8000-000000670103', '00000000-0000-4000-8000-000000670001', 'MINE-SCRIPT', '00000000-0000-4000-8000-0000000067a1', 'characters', 'document', 'document'),
  ('00000000-0000-4000-8000-000000670104', '00000000-0000-4000-8000-000000670001', 'THEIRS-SCRIPT', '00000000-0000-4000-8000-0000000067b2', 'characters', 'document', 'document');
insert into public.task_documents (task_id, user_id, content, char_count) values
  ('00000000-0000-4000-8000-000000670103', '00000000-0000-4000-8000-0000000067a1', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"MINE-TEXT"}]}]}', 9),
  ('00000000-0000-4000-8000-000000670104', '00000000-0000-4000-8000-0000000067b2', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"THEIRS-TEXT"}]}]}', 11);
insert into public.task_progress (task_id, user_id, progress_value, note, client_id) values
  ('00000000-0000-4000-8000-000000670101', '00000000-0000-4000-8000-0000000067a1', 3, 'MINE-MEMO', gen_random_uuid()),
  ('00000000-0000-4000-8000-000000670102', '00000000-0000-4000-8000-0000000067b2', 4, 'THEIRS-MEMO', gen_random_uuid());
insert into public.project_checkins (project_id, user_id, round_start, note, snapshot)
select '00000000-0000-4000-8000-000000670001', v.who::uuid, (now() at time zone 'Asia/Tokyo')::date - 2, v.note,
       jsonb_build_array(jsonb_build_object('task_id', v.task, 'title', v.title, 'metric', 'count', 'unit', 'p', 'target_amount', null, 'total', 3, 'status', 'doing'))
from (values
  ('00000000-0000-4000-8000-0000000067a1', 'MINE-CHECKIN', '00000000-0000-4000-8000-000000670101', 'MINE-TASK'),
  ('00000000-0000-4000-8000-0000000067b2', 'THEIRS-CHECKIN', '00000000-0000-4000-8000-000000670102', 'THEIRS-TASK')) v(who, note, task, title);
insert into public.project_links (project_id, title, url, added_by) values
  ('00000000-0000-4000-8000-000000670001', 'MINE-LINK', 'https://example.com/a', '00000000-0000-4000-8000-0000000067a1'),
  ('00000000-0000-4000-8000-000000670001', 'THEIRS-LINK', 'https://example.com/b', '00000000-0000-4000-8000-0000000067b2');
insert into public.nudges (from_user_id, to_user_id, pairing_id, type, content) values
  ('00000000-0000-4000-8000-0000000067a1', '00000000-0000-4000-8000-0000000067b2', '00000000-0000-4000-8000-0000000067f1', 'reaction', 'MINE-NUDGE'),
  ('00000000-0000-4000-8000-0000000067b2', '00000000-0000-4000-8000-0000000067a1', '00000000-0000-4000-8000-0000000067f1', 'reaction', 'THEIRS-NUDGE');
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, locale, user_agent) values
  ('00000000-0000-4000-8000-0000000067a1', 'https://fcm.googleapis.com/fcm/send/SECRET-ENDPOINT', repeat('k', 87), repeat('s', 22), 'ja', 'MINE-PHONE');
insert into private.google_credentials (user_id, refresh_token_enc) values
  ('00000000-0000-4000-8000-0000000067a1', 'SECRET-TOKEN');

-- A leaves the team: what they wrote there is still theirs.
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000067a1","role":"authenticated"}', true);
set local role authenticated;
select public.leave_pod('00000000-0000-4000-8000-0000000067f1');
do $$
declare
  mine jsonb := public.my_data();
  word text;
begin
  foreach word in array array['rls-test-da@andrew.ac.jp', 'MINE-NAME', 'MINE-TEXT', 'MINE-MEMO', 'MINE-CHECKIN',
                              'MINE-LINK', 'MINE-NUDGE', 'MINE-PHONE', 'RLS test class M'] loop
    if position(word in mine::text) = 0 then raise exception 'FAIL: % is missing from my own copy', word; end if;
  end loop;
  if mine::text ~ 'THEIRS' or mine::text ~ 'rls-test-d[bo]' then
    raise exception 'FAIL: a teammate''s data is in my copy';
  end if;
  if mine::text ~ 'SECRET' then raise exception 'FAIL: a key is in the copy'; end if;
  if mine::text ~ '00000000-0000-4000-8000' then raise exception 'FAIL: an id is in the copy'; end if;
  if (mine ->> 'nudges_received')::int <> 1 then raise exception 'FAIL: the nudge A got should be counted'; end if;
end $$;

-- B gets B's, O gets the class they made and nothing a student wrote.
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000067b2","role":"authenticated"}', true);
do $$
declare
  theirs text := public.my_data()::text;
begin
  if theirs !~ 'THEIRS-TEXT' or theirs !~ 'THEIRS-TASK' then raise exception 'FAIL: B should get B''s own data'; end if;
  if theirs ~ 'MINE' then raise exception 'FAIL: A''s data is in B''s copy'; end if;
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000067e5","role":"authenticated"}', true);
do $$
declare
  organizers text := public.my_data()::text;
begin
  if organizers !~ '"role": "organizer"' then raise exception 'FAIL: O''s class is missing'; end if;
  if organizers ~ 'MINE|THEIRS' then raise exception 'FAIL: a student''s data is in the teacher''s copy'; end if;
end $$;

-- Someone not signed in gets nothing.
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
do $$
begin
  perform public.my_data();
  raise exception 'FAIL: anon must not call my_data';
exception when insufficient_privilege then null;
end $$;
reset role;

select 'all RLS tests passed' as result;
rollback;
