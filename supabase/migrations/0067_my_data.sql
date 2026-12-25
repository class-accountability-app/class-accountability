-- =============================================================================
-- 0067_my_data.sql — a copy of everything the app keeps about me
-- =============================================================================
-- 設定 → 「自分のデータをダウンロード」. my_data() returns the caller's own data
-- as one JSON document; the app turns it into a text file. Read-only.
--
-- It is a security definer function because RLS alone would leave gaps: a
-- student can't read their own check-ins or answers from a team they have
-- left. It takes no argument, so it can only ever be about the caller.
--
-- In it: what the person wrote, logged, chose or owns, including the text they
-- wrote in Study Pods. Never in it: anything about a teammate (no names, no
-- ids; a nudge I got is their writing, so only the number is there), keys and
-- tokens (Google's, push, calendar), and records that only run the app
-- (sessions, queued pushes, sync times). Earlier versions of a text are only
-- counted: the editor shows and restores them, and 50 copies would make the
-- file too big to send.
--
-- rls_my_data.sql lists every column that points at a person and fails when a
-- new one appears: decide there whether it belongs in the copy.
-- Standalone after 0062. Test: supabase/tests/rls_my_data.sql.
-- =============================================================================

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
