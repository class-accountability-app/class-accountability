-- =============================================================================
-- 0074: the join pages say when a class takes no new students
-- =============================================================================
-- A class without a plan this semester (0057) or a closed one (0064) takes no
-- new students. Someone with the link only heard that after pressing 参加する:
-- class_by_join_code and pod_by_join_code named the class but not that. Both
-- get one more column, takes_students, and /join/{code}, /team/{code} and
-- /welcome say it instead of offering a button that can't work.
--
-- Nothing else changes: same rows, same callers, and joining itself is still
-- refused where it always was (SP021, SP023). Whether a class has a plan is not
-- said, only that it takes nobody new, as the refusal already did.
--
-- Standalone after 0073. The app works before it (the column is missing: the
-- button shows, as until now) and the app from before works after it.
--
-- A new column changes the return type, so both are dropped and made again;
-- nothing in the database calls them.
-- =============================================================================

-- What join_class_by_code and the trigger on class_memberships check.
create function private.class_takes_students(p_class uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select c.closed_at is null and private.class_plan_now(c.id) is not null
  from public.classes c
  where c.id = p_class;
$$;
revoke execute on function private.class_takes_students(uuid) from public, anon, authenticated;

drop function public.class_by_join_code(text);

create function public.class_by_join_code(code text)
returns table (
  id uuid, name text, university text, term text, member_count bigint, is_member boolean, takes_students boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select c.id, c.name, c.university, c.term,
         (select count(*) from class_memberships cm
          where cm.class_id = c.id and cm.role = 'student'),
         exists (
           select 1 from class_memberships cm
           where cm.class_id = c.id and cm.user_id = auth.uid()
         ),
         private.class_takes_students(c.id)
  from classes c
  where c.join_code = upper(regexp_replace(class_by_join_code.code, '[\s-]', '', 'g'));
$$;
revoke execute on function public.class_by_join_code(text) from public, anon;
grant execute on function public.class_by_join_code(text) to authenticated;

drop function public.pod_by_join_code(text);

create function public.pod_by_join_code(code text)
returns table (
  pod_id uuid, class_id uuid, class_name text, member_count integer, is_member boolean, in_class boolean,
  team_limit integer, takes_students boolean
)
language sql
security definer
set search_path = public
stable
as $$
  select p.id, c.id, c.name,
         (select count(*)::integer from pairing_members pm where pm.pairing_id = p.id),
         exists (select 1 from pairing_members pm where pm.pairing_id = p.id and pm.user_id = auth.uid()),
         exists (select 1 from class_memberships cm where cm.class_id = c.id and cm.user_id = auth.uid()),
         c.team_size_limit::integer,
         private.class_takes_students(c.id)
  from pod_join_codes j
  join pairings p on p.id = j.pod_id and p.status = 'active'
  join classes c on c.id = p.class_id
  -- Qualified: in a SQL function a bare `code` would mean the column.
  where auth.uid() is not null
    and j.code = upper(regexp_replace(pod_by_join_code.code, '[\s-]', '', 'g'));
$$;
revoke execute on function public.pod_by_join_code(text) from public, anon;
grant execute on function public.pod_by_join_code(text) to authenticated;
