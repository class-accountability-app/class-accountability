-- =============================================================================
-- 0057_class_plans.sql — a plan per class and semester (the author's choice of
-- 2026-12-18; docs/plans/monetization-and-marketing.md)
-- =============================================================================
--
-- Students never pay. A teacher pays for classes beyond their free one:
--
-- - A SEMESTER (term) runs April–September or October–March, by the Tokyo
--   calendar. public.term_start(day) gives the 1 April or 1 October it
--   belongs to.
-- - public.class_plans: one row per class and term, `kind`
--     free     the organizer's one free class this term (at most one per
--              organizer and term: partial unique index);
--     paid     paid by card (written by PR 2's payment function, service_role);
--     invoice  paid by invoice: the project owner adds the row by SQL;
--     legacy   every class that existed before this migration, free through
--              31 March 2027 (term 2026-10-01), without using up anyone's
--              free class.
--   Organizers of the class read its rows; nobody writes them from a client.
-- - private.organizer_licenses: a department / site license per organizer
--   account, `valid_until` (a Tokyo day). Every class that organizer made is
--   covered while it lasts. Only the project owner writes it, by SQL.
-- - A NEW CLASS takes its organizer's free class for this term when it is
--   still unused (trigger classes_take_free_plan).
-- - use_free_class(class): the organizer puts this term's free class on a
--   class that has no plan yet (SP022 when it is already used elsewhere).
-- - THE GATE: join_class_by_code and join_pod_by_code refuse a NEW member
--   when the class has no plan this term (SP021). Students already in the
--   class keep everything: nobody is cut off mid-term.
-- - class_plan_status(class): the organizer's view for the Plan card.
--
-- Owner's SQL (the dashboard's SQL editor):
--   -- an invoice was paid for one class this term
--   insert into public.class_plans (class_id, organizer_id, term_start, kind)
--   select id, created_by, public.term_start(public.tokyo_today()), 'invoice'
--   from public.classes where id = '<class id>';
--   -- a department license for one teacher until the end of March 2028
--   insert into private.organizer_licenses (user_id, valid_until, note)
--   values ('<profile id>', '2028-03-31', 'Dept. of X, invoice 2027-001')
--   on conflict (user_id) do update set valid_until = excluded.valid_until, note = excluded.note;
--
-- Test: supabase/tests/rls_class_plans.sql.
-- =============================================================================

-- 1. TERMS --------------------------------------------------------------------------

create or replace function public.tokyo_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Tokyo')::date;
$$;

-- The 1 April or 1 October a day's semester starts on.
create or replace function public.term_start(p_day date)
returns date
language sql
immutable
set search_path = ''
as $$
  select case
    when extract(month from p_day) between 4 and 9 then make_date(extract(year from p_day)::int, 4, 1)
    when extract(month from p_day) >= 10 then make_date(extract(year from p_day)::int, 10, 1)
    else make_date(extract(year from p_day)::int - 1, 10, 1)
  end;
$$;

-- The last day of the semester that starts on p_term_start.
create or replace function public.term_end(p_term_start date)
returns date
language sql
immutable
set search_path = ''
as $$
  select (p_term_start + interval '6 months' - interval '1 day')::date;
$$;

grant execute on function public.tokyo_today() to anon, authenticated;
grant execute on function public.term_start(date) to anon, authenticated;
grant execute on function public.term_end(date) to anon, authenticated;

-- 2. TABLES -------------------------------------------------------------------------

create table public.class_plans (
  id           uuid primary key default gen_random_uuid(),
  class_id     uuid not null references public.classes(id) on delete cascade,
  -- Whose free class this is (kind = 'free'); kept for the others too.
  organizer_id uuid references public.profiles(id) on delete set null,
  term_start   date not null
    constraint class_plans_term_start check (term_start = public.term_start(term_start)),
  kind         text not null
    constraint class_plans_kind check (kind in ('free', 'paid', 'invoice', 'legacy')),
  created_at   timestamptz not null default now(),
  constraint class_plans_one_per_term unique (class_id, term_start)
);

alter table public.class_plans enable row level security;

-- One free class per organizer and term.
create unique index class_plans_one_free_per_organizer
  on public.class_plans (organizer_id, term_start)
  where kind = 'free';

create policy "organizers read their class plans" on public.class_plans
  for select to authenticated
  using (public.is_class_organizer(class_id));

-- Logged out: nothing. Signed in: read through the policy, never write.
revoke all on public.class_plans from anon;
revoke insert, update, delete, truncate on public.class_plans from authenticated;

create table private.organizer_licenses (
  user_id     uuid primary key references public.profiles(id) on delete cascade,
  valid_until date not null,
  note        text,
  created_at  timestamptz not null default now()
);

alter table private.organizer_licenses enable row level security;
revoke all on private.organizer_licenses from public, anon, authenticated;

-- 3. WHAT COVERS A CLASS TODAY -------------------------------------------------------

-- 'license', the plan's kind for this term, or null (no plan: no new members).
create or replace function private.class_plan_now(p_class uuid)
returns text
language sql
security definer
set search_path = ''
stable
as $$
  select coalesce(
    (select 'license'
     from public.classes c
     join private.organizer_licenses l on l.user_id = c.created_by
     where c.id = p_class and l.valid_until >= public.tokyo_today()),
    (select cp.kind
     from public.class_plans cp
     where cp.class_id = p_class
       and cp.term_start = public.term_start(public.tokyo_today()))
  );
$$;

revoke execute on function private.class_plan_now(uuid) from public, anon, authenticated;

-- 4. EXISTING CLASSES: FREE THROUGH 31 MARCH 2027 -----------------------------------

insert into public.class_plans (class_id, organizer_id, term_start, kind)
select c.id, c.created_by, date '2026-10-01', 'legacy'
from public.classes c
on conflict (class_id, term_start) do nothing;

-- 5. A NEW CLASS TAKES THE FREE CLASS WHEN IT IS UNUSED ------------------------------

create or replace function private.take_free_plan()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  term date := public.term_start(public.tokyo_today());
begin
  if new.created_by is not null and not exists (
    select 1 from public.class_plans
    where organizer_id = new.created_by and term_start = term and kind = 'free'
  ) then
    insert into public.class_plans (class_id, organizer_id, term_start, kind)
    values (new.id, new.created_by, term, 'free')
    on conflict do nothing;
  end if;
  return null;
end;
$$;

revoke execute on function private.take_free_plan() from public, anon, authenticated;

create trigger classes_take_free_plan
  after insert on public.classes
  for each row execute function private.take_free_plan();

-- 6. THE ORGANIZER PUTS THIS TERM'S FREE CLASS ON A CLASS ----------------------------

create or replace function public.use_free_class(p_class uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  term date := public.term_start(public.tokyo_today());
  owner_id uuid;
begin
  if not public.is_class_organizer(p_class) then
    raise exception 'only the class organizer can choose the free class' using errcode = '42501';
  end if;
  -- Already covered this term: nothing to do.
  if private.class_plan_now(p_class) is not null then
    return;
  end if;
  -- The free class belongs to the organizer who made the class.
  select created_by into owner_id from classes where id = p_class;
  if owner_id is distinct from auth.uid() then
    raise exception 'only the class organizer can choose the free class' using errcode = '42501';
  end if;
  -- Two tabs at once: lock this organizer's plans first.
  perform 1 from profiles where id = owner_id for update;
  if exists (select 1 from class_plans where organizer_id = owner_id and term_start = term and kind = 'free') then
    raise exception 'the free class of this semester is already used' using errcode = 'SP022';
  end if;
  insert into class_plans (class_id, organizer_id, term_start, kind)
  values (p_class, owner_id, term, 'free');
end;
$$;

revoke execute on function public.use_free_class(uuid) from public, anon;
grant execute on function public.use_free_class(uuid) to authenticated;

-- 7. THE ORGANIZER'S VIEW --------------------------------------------------------------

-- One row for the class's organizer, none for anyone else:
--   kind           'license', 'free', 'paid', 'invoice', 'legacy' or null (no plan)
--   term_start, term_end   this semester
--   covered_until  the last day the class is covered (license or term end), or null
--   free_available whether this organizer's free class of this term is unused
create or replace function public.class_plan_status(p_class uuid)
returns table (kind text, term_start date, term_end date, covered_until date, free_available boolean)
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  term date := public.term_start(public.tokyo_today());
  owner_id uuid;
  plan text;
  license_until date;
begin
  if not public.is_class_organizer(p_class) then
    return;
  end if;
  select created_by into owner_id from classes where id = p_class;
  plan := private.class_plan_now(p_class);
  select l.valid_until into license_until
  from private.organizer_licenses l
  where l.user_id = owner_id and l.valid_until >= public.tokyo_today();

  return query select
    plan,
    term,
    public.term_end(term),
    case when plan = 'license' then license_until
         when plan is not null then public.term_end(term)
    end,
    owner_id is not null and not exists (
      select 1 from class_plans cp
      where cp.organizer_id = owner_id and cp.term_start = term and cp.kind = 'free'
    );
end;
$$;

revoke execute on function public.class_plan_status(uuid) from public, anon;
grant execute on function public.class_plan_status(uuid) to authenticated;

-- 8. THE GATE: NO NEW MEMBERS IN A CLASS WITHOUT A PLAN ------------------------------

-- 0015's join_class_by_code with the plan check before a new member is added.
create or replace function public.join_class_by_code(code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  target_class uuid;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  select c.id into target_class
  from classes c
  where c.join_code = upper(regexp_replace(code, '[\s-]', '', 'g'));

  if target_class is null then
    return null;
  end if;

  -- Already in it (either role): nothing to check.
  if exists (select 1 from class_memberships where class_id = target_class and user_id = auth.uid()) then
    return target_class;
  end if;

  if private.class_plan_now(target_class) is null then
    raise exception 'this class is not taking new students' using errcode = 'SP021';
  end if;

  insert into class_memberships (user_id, class_id, role)
  values (auth.uid(), target_class, 'student')
  on conflict (user_id, class_id) do nothing;

  return target_class;
end;
$$;

-- 0053's join_pod_by_code with the same check when it also joins the class.
create or replace function public.join_pod_by_code(code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  target_pod uuid;
  target_class uuid;
  my_role text;
  members integer;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  select p.id, p.class_id into target_pod, target_class
  from pod_join_codes j
  join pairings p on p.id = j.pod_id and p.status = 'active'
  where j.code = upper(regexp_replace(join_pod_by_code.code, '[\s-]', '', 'g'));

  if target_pod is null then
    raise exception 'no team with this code' using errcode = 'SP015';
  end if;

  -- Already in it: nothing to do.
  if exists (select 1 from pairing_members where pairing_id = target_pod and user_id = auth.uid()) then
    return target_pod;
  end if;

  select role into my_role from class_memberships where class_id = target_class and user_id = auth.uid();
  if my_role = 'organizer' then
    raise exception 'organizers are not in pods' using errcode = 'SP003';
  end if;

  -- Joining the class too: only while it has a plan this term (0057).
  if my_role is null and private.class_plan_now(target_class) is null then
    raise exception 'this class is not taking new students' using errcode = 'SP021';
  end if;

  -- Two people joining the last seat at once: lock the pod row first.
  perform 1 from pairings where id = target_pod for update;
  select count(*) into members from pairing_members where pairing_id = target_pod;
  if members >= private.team_size_limit(target_class) then
    raise exception 'this team is full' using errcode = 'SP014';
  end if;

  if my_role is null then
    insert into class_memberships (user_id, class_id, role)
    values (auth.uid(), target_class, 'student')
    on conflict (user_id, class_id) do nothing;
  end if;

  -- 0012's trigger refuses a second pod in this class (SP002); 0015's, a
  -- non-student (SP003).
  insert into pairing_members (pairing_id, user_id) values (target_pod, auth.uid());

  -- Invitations and requests about me in this class are settled now.
  delete from pod_invitations
  where class_id = target_class and invitee_id = auth.uid() and status = 'pending';

  return target_pod;
end;
$$;

-- `create or replace` keeps the grants; stated again so this file reads whole.
revoke execute on function public.join_class_by_code(text) from public, anon;
grant execute on function public.join_class_by_code(text) to authenticated;
revoke execute on function public.join_pod_by_code(text) from public, anon;
grant execute on function public.join_pod_by_code(text) to authenticated;
