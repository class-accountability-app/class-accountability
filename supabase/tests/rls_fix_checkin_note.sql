-- =============================================================================
-- rls_fix_checkin_note.sql — 0066: correct the note on my own check-in
-- =============================================================================
-- Run as one script. ONE transaction, rolled back at the end.
-- Class C: organizer T, students A and B in one team, X in no team.
-- Project P: started 20 days ago, a check-in every 4 days, so today is the
-- first day of a round. A has a check-in in this round, the one before and the
-- one before that; B has one in this round.
-- =============================================================================
begin;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000066a1', 'rls-test-fa@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000066b2', 'rls-test-fb@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000066e5', 'rls-test-ft@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000066f7', 'rls-test-fx@andrew.ac.jp', 'authenticated', 'authenticated');

insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000066c001', 'RLS class C', 'U', 'T', '00000000-0000-4000-8000-0000000066e5');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000066e5', '00000000-0000-4000-8000-00000066c001', 'organizer'),
  ('00000000-0000-4000-8000-0000000066a1', '00000000-0000-4000-8000-00000066c001', 'student'),
  ('00000000-0000-4000-8000-0000000066b2', '00000000-0000-4000-8000-00000066c001', 'student'),
  ('00000000-0000-4000-8000-0000000066f7', '00000000-0000-4000-8000-00000066c001', 'student')
on conflict (user_id, class_id) do nothing;
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-000000660f01', '00000000-0000-4000-8000-00000066c001');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-000000660f01', '00000000-0000-4000-8000-0000000066a1'),
  ('00000000-0000-4000-8000-000000660f01', '00000000-0000-4000-8000-0000000066b2');
insert into public.projects (id, pairing_id, title, created_by, start_date, checkin_every_days) values
  ('00000000-0000-4000-8000-000000660001', '00000000-0000-4000-8000-000000660f01', 'P',
   '00000000-0000-4000-8000-0000000066a1', public.tokyo_today() - 20, 4);
insert into public.project_checkins (id, project_id, user_id, round_start, note, snapshot, created_at) values
  ('00000000-0000-4000-8000-000000660c01', '00000000-0000-4000-8000-000000660001', '00000000-0000-4000-8000-0000000066a1', public.tokyo_today(),     'typo',     '[{"title":"S"}]', now() - interval '1 minute'),
  ('00000000-0000-4000-8000-000000660c02', '00000000-0000-4000-8000-000000660001', '00000000-0000-4000-8000-0000000066a1', public.tokyo_today() - 4, 'previous', '[]', now() - interval '4 days'),
  ('00000000-0000-4000-8000-000000660c03', '00000000-0000-4000-8000-000000660001', '00000000-0000-4000-8000-0000000066a1', public.tokyo_today() - 8, 'old',      '[]', now() - interval '8 days'),
  ('00000000-0000-4000-8000-000000660c04', '00000000-0000-4000-8000-000000660001', '00000000-0000-4000-8000-0000000066b2', public.tokyo_today(),     'from B',   '[]', now());

create function pg_temp.refused(checkin uuid, who text) returns void language plpgsql as $$
begin
  perform public.update_checkin_note(checkin, 'changed');
  raise exception 'FAIL: % changed a note', who;
exception when insufficient_privilege then null;
end $$;

-- 1. A: this round and the one before; add, change, clear; nothing else moves.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000066a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  c1 constant uuid := '00000000-0000-4000-8000-000000660c01';
  c2 constant uuid := '00000000-0000-4000-8000-000000660c02';
begin
  perform public.update_checkin_note(c1, '  fixed  ');
  if not exists (select 1 from public.project_checkins where id = c1 and note = 'fixed'
                   and snapshot = '[{"title":"S"}]' and round_start = public.tokyo_today()
                   and created_at = now() - interval '1 minute') then
    raise exception 'FAIL: only the note should change, trimmed';
  end if;
  perform public.update_checkin_note(c2, '   ');
  if (select note from public.project_checkins where id = c2) is not null then
    raise exception 'FAIL: an empty note should clear it';
  end if;
  perform public.update_checkin_note(c2, 'added later');
  if (select note from public.project_checkins where id = c2) is distinct from 'added later' then
    raise exception 'FAIL: a note can be added to the previous round';
  end if;
  begin
    perform public.update_checkin_note(c1, repeat('x', 281));
    raise exception 'FAIL: a 281-character note was saved';
  exception when check_violation then null;
  end;
  begin
    update public.project_checkins set note = 'direct', snapshot = '[]' where id = c1;
    raise exception 'FAIL: A updated a check-in directly';
  exception when insufficient_privilege then null;
  end;
end $$;
select pg_temp.refused('00000000-0000-4000-8000-000000660c03', 'A, two rounds late,');
select pg_temp.refused('00000000-0000-4000-8000-000000660c04', 'A, on B''s check-in,');
select pg_temp.refused('00000000-0000-4000-8000-0000006600ff', 'A, on no check-in,');

-- 2. A teammate, a classmate, the organizer and a logged-out visitor.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000066b2","role":"authenticated"}', true);
select pg_temp.refused('00000000-0000-4000-8000-000000660c01', 'a teammate');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000066f7","role":"authenticated"}', true);
select pg_temp.refused('00000000-0000-4000-8000-000000660c01', 'a classmate');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000066e5","role":"authenticated"}', true);
select pg_temp.refused('00000000-0000-4000-8000-000000660c01', 'the organizer');
reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;
select pg_temp.refused('00000000-0000-4000-8000-000000660c01', 'anon');
reset role;

-- 3. A finished project is read-only.
update public.projects set status = 'done', finished_at = now() where id = '00000000-0000-4000-8000-000000660001';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000066a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.update_checkin_note('00000000-0000-4000-8000-000000660c01', 'after the end');
  raise exception 'FAIL: a note in a finished project changed';
exception when sqlstate 'SP016' then null;
end $$;
reset role;
update public.projects set status = 'active', finished_at = null where id = '00000000-0000-4000-8000-000000660001';

-- 4. Someone who left the team can't reach back in, and B's note never moved.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000066a1","role":"authenticated"}', true);
set local role authenticated;
select public.leave_pod('00000000-0000-4000-8000-000000660f01');
select pg_temp.refused('00000000-0000-4000-8000-000000660c01', 'A, after leaving,');
reset role;
do $$
begin
  if (select string_agg(note, '|' order by id) from public.project_checkins
      where project_id = '00000000-0000-4000-8000-000000660001') <> 'fixed|added later|old|from B' then
    raise exception 'FAIL: a refused change left a trace';
  end if;
end $$;

select 'all RLS tests passed' as result;
rollback;
