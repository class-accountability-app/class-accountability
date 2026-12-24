-- 0060: database hardening from Supabase's advisor (run on the live project
-- on 2026-12-20; the author's choice to do it before the next features).
-- Nothing a user can see or do changes: same rules, same results.
--
-- 1. SEARCH PATH. Nine functions ran with the caller's search_path, so a role
--    that could create objects in a schema on that path could shadow a name
--    they use. Their bodies only use new/old, now(), current_user and the
--    already-qualified public.task_sources, so an empty search_path is safe.
--    Any later `create or replace` of these functions must keep
--    `set search_path` (CI checks new migrations, see ci.yml).
--
-- 2. POLICIES. Sixteen policies called auth.uid() once per row. Wrapped in
--    (select auth.uid()) Postgres computes it once per query. The expressions
--    are otherwise exactly what pg_policies showed on 2026-12-20.
--
-- 3. INDEXES. Eighteen foreign keys had no index, so deleting a profile,
--    class, poll or project (delete_my_account's cascades, removing a team)
--    had to scan each referencing table. One plain index each.
--
-- Left as they are, on purpose:
--   - security definer functions callable by authenticated: they are the
--     app's only write paths, and each checks the caller itself;
--   - signup_university_only() callable by anon: the login page needs it (0056);
--   - "RLS enabled, no policy" on private tables, push_events and
--     push_held_nudges: no client may touch them;
--   - leaked-password protection: there are no passwords (email codes only);
--   - two unused indexes and the multiple permissive SELECT policies: harmless
--     at this size.
--
-- Standalone: it touches nothing 0057–0059 create, so it can be applied before
-- or after them. Test: supabase/tests/rls_db_hardening.sql; dry60.sql runs it
-- with the tests of the tables it touches.

-- =============================================================================
-- 1. SEARCH PATH
-- =============================================================================
alter function public.keep_class_project_link() set search_path = '';
alter function public.keep_project_identity() set search_path = '';
alter function public.keep_task_progress_identity() set search_path = '';
alter function public.set_task_progress_time() set search_path = '';
alter function public.keep_task_source() set search_path = '';
alter function public.keep_meeting_vote_identity() set search_path = '';
alter function public.keep_project_status() set search_path = '';
alter function public.checkin_round_start(date, integer, date) set search_path = '';
alter function private.teacher_view_since() set search_path = '';

-- =============================================================================
-- 2. POLICIES: auth.uid() once per query
-- =============================================================================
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

-- =============================================================================
-- 3. INDEXES on foreign keys
-- =============================================================================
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
