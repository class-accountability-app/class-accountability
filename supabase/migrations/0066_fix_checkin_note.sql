-- =============================================================================
-- 0066_fix_checkin_note.sql — correct the note on my own check-in
-- =============================================================================
-- submit_checkin (0022) writes a check-in once and nothing could change it, so
-- a typo in the note stayed in front of the team and the teacher. Now the
-- member who shared it can change the note, add one, or clear it.
--
-- Only the note. The snapshot (the numbers) and the time stay what the
-- database recorded, and nobody else's check-in can be touched. It works for
-- the round that is running and the one before it, the two the check-in page
-- shows; older rounds stay as the team read them. A finished project stays
-- read-only (SP016, like 0033).
--
-- Still no UPDATE grant or policy on project_checkins: this function is the
-- only way in. Standalone: needs only 0022 and 0033.
-- Test: supabase/tests/rls_fix_checkin_note.sql.
-- =============================================================================

create or replace function public.update_checkin_note(p_checkin uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me    uuid := auth.uid();
  mine  public.project_checkins;
  proj  public.projects;
  clean text := nullif(btrim(p_note), '');
begin
  select * into mine from public.project_checkins c where c.id = p_checkin and c.user_id = me;
  if not found or not public.is_project_member(mine.project_id) then
    raise exception 'not your check-in' using errcode = '42501';
  end if;

  select * into proj from public.projects p where p.id = mine.project_id;
  if proj.status = 'done' then
    raise exception 'the project is finished' using errcode = 'SP016';
  end if;
  if mine.round_start < public.checkin_round_start(proj.start_date, proj.checkin_every_days, public.tokyo_today())
                        - proj.checkin_every_days then
    raise exception 'this check-in is too old to change' using errcode = '42501';
  end if;
  if char_length(clean) > 280 then
    raise exception 'note too long' using errcode = '23514';
  end if;

  update public.project_checkins c set note = clean where c.id = mine.id;
end;
$$;

revoke execute on function public.update_checkin_note(uuid, text) from public, anon;
grant execute on function public.update_checkin_note(uuid, text) to authenticated;
