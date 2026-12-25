-- =============================================================================
-- dry67.sql — dry run of 0067 with tests
-- =============================================================================
-- Paste this whole file into the Supabase dashboard's SQL editor and run it.
-- It is ONE transaction that ends in ROLLBACK: nothing is kept. Success is the
-- final row: result = 'dry run passed: 0067 with 2 tests'. A failure
-- shows 'FAIL: ...' instead.
-- Made from the migration, rls_my_data and rls_db_hardening (each without its
-- own begin/rollback, comment lines left out, each rolled back to a savepoint).
-- Regenerate it if any of those files change.
-- =============================================================================
begin;
set local lock_timeout = '10s';
create or replace function public.my_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'account', (
      select jsonb_build_object(
        'email', u.email, 'name', p.display_name, 'university', p.university, 'created_at', p.created_at,
        'teacher', p.can_create_classes, 'teacher_since', p.organizer_since)
      from public.profiles p join auth.users u on u.id = p.id where p.id = me),
    'classes', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', c.name, 'university', c.university, 'term', c.term, 'role', m.role, 'joined_at', m.joined_at)
        order by m.joined_at), '[]')
      from public.class_memberships m join public.classes c on c.id = m.class_id where m.user_id = me),
    'teams', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'class', c.name, 'name', t.name, 'joined_at', m.joined_at) order by m.joined_at), '[]')
      from public.pairing_members m
      join public.pairings t on t.id = m.pairing_id
      join public.classes c on c.id = t.class_id where m.user_id = me),
    'invitations', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'class', c.name, 'kind', i.kind, 'sent', i.inviter_id = me, 'status', i.status, 'at', i.created_at)
        order by i.created_at), '[]')
      from public.pod_invitations i join public.classes c on c.id = i.class_id
      where me in (i.inviter_id, i.invitee_id)),
    'projects_started', (
      select coalesce(jsonb_agg(jsonb_build_object('title', pr.title, 'at', pr.created_at) order by pr.created_at), '[]')
      from public.projects pr where pr.created_by = me),
    'tasks', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'project', pr.title, 'title', t.title, 'metric', t.metric, 'unit', t.unit, 'target', t.target_amount,
        'status', t.status, 'due', t.due, 'done_at', t.done_at, 'stuck_note', t.stuck_note)
        order by pr.created_at, t.position, t.created_at), '[]')
      from public.project_tasks t join public.projects pr on pr.id = t.project_id where t.owner_id = me),
    'files', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'project', pr.title, 'task', t.title, 'name', s.label, 'at', s.linked_at) order by s.linked_at), '[]')
      from public.task_sources s
      join public.project_tasks t on t.id = s.task_id
      join public.projects pr on pr.id = t.project_id where s.linked_by = me),
    'progress', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'project', pr.title, 'task', t.title, 'metric', t.metric, 'unit', t.unit, 'value', g.progress_value,
        'note', g.note, 'source', g.source, 'at', g.logged_at) order by g.logged_at), '[]')
      from public.task_progress g
      join public.project_tasks t on t.id = g.task_id
      join public.projects pr on pr.id = t.project_id where g.user_id = me),
    'checkins', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'project', pr.title, 'note', k.note, 'at', k.created_at,
        'tasks', (select coalesce(jsonb_agg(x - 'task_id'), '[]') from jsonb_array_elements(k.snapshot) x))
        order by k.created_at), '[]')
      from public.project_checkins k join public.projects pr on pr.id = k.project_id where k.user_id = me),
    'writing', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'project', pr.title, 'task', t.title, 'content', d.content, 'characters', d.char_count, 'at', d.updated_at,
        'versions', (select count(*) from public.task_document_versions v where v.task_id = d.task_id and v.user_id = me))
        order by d.updated_at), '[]')
      from public.task_documents d
      join public.project_tasks t on t.id = d.task_id
      join public.projects pr on pr.id = t.project_id where d.user_id = me),
    'polls_started', (
      select coalesce(jsonb_agg(jsonb_build_object('project', pr.title, 'title', q.title, 'at', q.created_at)
        order by q.created_at), '[]')
      from public.meeting_polls q join public.projects pr on pr.id = q.project_id where q.created_by = me),
    'poll_answers', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'project', pr.title, 'title', q.title, 'time', o.starts_at, 'answer', v.answer) order by o.starts_at), '[]')
      from public.meeting_poll_votes v
      join public.meeting_poll_options o on o.id = v.option_id
      join public.meeting_polls q on q.id = o.poll_id
      join public.projects pr on pr.id = q.project_id where v.user_id = me),
    'links', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'project', pr.title, 'title', l.title, 'url', l.url, 'at', l.created_at) order by l.created_at), '[]')
      from public.project_links l join public.projects pr on pr.id = l.project_id where l.added_by = me),
    'nudges_sent', (
      select coalesce(jsonb_agg(jsonb_build_object('text', n.content, 'at', n.created_at) order by n.created_at), '[]')
      from public.nudges n where n.from_user_id = me),
    'nudges_received', (select count(*) from public.nudges n where n.to_user_id = me),
    'settings', jsonb_build_object(
      'last_seen_at', (select s.last_seen_at from public.member_presence s where s.user_id = me),
      'share_online', (select s.share_online from public.member_presence s where s.user_id = me),
      'away_until', (select s.away_until from public.member_presence s where s.user_id = me),
      'research_excluded', exists (select 1 from private.research_excluded_users x where x.user_id = me),
      'google_since', (select g.connected_at from private.google_credentials g where g.user_id = me),
      'calendar_since', (select f.created_at from public.calendar_feeds f where f.user_id = me),
      'devices', (
        select coalesce(jsonb_agg(jsonb_build_object('name', d.user_agent, 'at', d.created_at) order by d.created_at), '[]')
        from public.push_subscriptions d where d.user_id = me)),
    'announcements', (
      select coalesce(jsonb_agg(jsonb_build_object('class', c.name, 'text', a.body, 'at', a.created_at)
        order by a.created_at), '[]')
      from public.class_announcements a join public.classes c on c.id = a.class_id where a.created_by = me),
    'plans', (
      select coalesce(jsonb_agg(jsonb_build_object('class', c.name, 'term_start', l.term_start, 'kind', l.kind)
        order by l.term_start, l.created_at), '[]')
      from public.class_plans l join public.classes c on c.id = l.class_id where l.organizer_id = me),
    'licence_until', (select o.valid_until from private.organizer_licenses o where o.user_id = me),
    'payments', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'class', c.name, 'term_start', y.term_start, 'amount', y.amount, 'currency', y.currency, 'at', y.paid_at)
        order by y.paid_at), '[]')
      from private.payments y left join public.classes c on c.id = y.class_id where y.organizer_id = me)
  );
end;
$$;
revoke execute on function public.my_data() from public, anon;
grant execute on function public.my_data() to authenticated;
savepoint t;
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
      'public.profiles.id', 'public.class_memberships.user_id', 'public.pairing_members.user_id',
      'public.pod_invitations.inviter_id', 'public.pod_invitations.invitee_id', 'public.projects.created_by',
      'public.project_tasks.owner_id', 'public.task_sources.linked_by', 'public.task_progress.user_id',
      'public.project_checkins.user_id', 'public.task_documents.user_id', 'public.meeting_polls.created_by',
      'public.meeting_poll_votes.user_id', 'public.project_links.added_by', 'public.nudges.from_user_id',
      'public.nudges.to_user_id', 'public.member_presence.user_id', 'public.calendar_feeds.user_id',
      'public.push_subscriptions.user_id', 'public.class_announcements.created_by', 'public.class_plans.organizer_id',
      'private.google_credentials.user_id', 'private.research_excluded_users.user_id',
      'private.organizer_licenses.user_id', 'private.payments.organizer_id',
      'public.classes.created_by', 'public.meeting_notes.updated_by',
      'public.push_events.user_id', 'private.google_sync_requests.user_id'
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
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
do $$
begin
  perform public.my_data();
  raise exception 'FAIL: anon must not call my_data';
exception when insufficient_privilege then null;
end $$;
reset role;
reset role;
rollback to savepoint t;
savepoint t;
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
reset role;
rollback to savepoint t;
select 'dry run passed: 0067 with 2 tests' as result;
rollback;
