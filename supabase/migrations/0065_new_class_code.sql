-- =============================================================================
-- 0065_new_class_code.sql — a new code for a class
-- =============================================================================
-- A student taken out of a class (0064) still knows its code, and a link can
-- end up with people it wasn't meant for. The class's organizer can now
-- replace the code: the old link, QR and code stop working at once.
--
-- A team's code lets someone into the class too (join_pod_by_code, 0028), and
-- whoever was in a team knows it. So the same call replaces the code of every
-- team in the class; otherwise the old way in would stay open. Teams see
-- their new code on their board. Nobody who is in the class leaves it.
--
-- Standalone: needs only 0028. keep_join_code (0012) still refuses a client
-- that changes classes.join_code itself.
-- Test: supabase/tests/rls_new_class_code.sql.
-- =============================================================================

create or replace function public.new_class_join_code(p_class uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  fresh text;
begin
  if not public.is_class_organizer(p_class) then
    raise exception 'only the class organizer can change the code' using errcode = '42501';
  end if;
  -- 0028's generator: unlike 0012's, it also avoids every team's code.
  fresh := public.generate_pod_join_code();
  update classes set join_code = fresh where id = p_class;
  update pod_join_codes j
  set code = public.generate_pod_join_code(), created_at = now()
  from pairings p
  where p.id = j.pod_id and p.class_id = p_class;
  return fresh;
end;
$$;

revoke execute on function public.new_class_join_code(uuid) from public, anon;
grant execute on function public.new_class_join_code(uuid) to authenticated;
