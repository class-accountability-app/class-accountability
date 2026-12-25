-- =============================================================================
-- dry57_59.sql — dry run of 0057 + 0058 + 0059 with tests
-- =============================================================================
-- Paste this whole file into the Supabase dashboard's SQL editor and run it.
-- It is ONE transaction that ends in ROLLBACK: nothing is kept. Success is the
-- final row: result = 'dry run passed: 0057 + 0058 + 0059 with 6 tests'. A failure
-- shows 'FAIL: ...' instead.
-- Made from the migrations and rls_class_plans, rls_class_payments, rls_team_join_code, rls_team_size_limit, rls_organizer_tools, rls_become_organizer (each without its own begin/rollback;
-- comment lines left out, each rolled
-- back to a savepoint, so tests can use the same made-up users). Regenerate it if any of those files change.
-- =============================================================================
begin;
set local lock_timeout = '10s';
create or replace function public.tokyo_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Tokyo')::date;
$$;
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
create table public.class_plans (
  id           uuid primary key default gen_random_uuid(),
  class_id     uuid not null references public.classes(id) on delete cascade,
  organizer_id uuid references public.profiles(id) on delete set null,
  term_start   date not null
    constraint class_plans_term_start check (term_start = public.term_start(term_start)),
  kind         text not null
    constraint class_plans_kind check (kind in ('free', 'paid', 'invoice', 'legacy')),
  created_at   timestamptz not null default now(),
  constraint class_plans_one_per_term unique (class_id, term_start)
);
alter table public.class_plans enable row level security;
create unique index class_plans_one_free_per_organizer
  on public.class_plans (organizer_id, term_start)
  where kind = 'free';
create policy "organizers read their class plans" on public.class_plans
  for select to authenticated
  using (public.is_class_organizer(class_id));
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
insert into public.class_plans (class_id, organizer_id, term_start, kind)
select c.id, c.created_by, date '2026-10-01', 'legacy'
from public.classes c
on conflict (class_id, term_start) do nothing;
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
  if private.class_plan_now(p_class) is not null then
    return;
  end if;
  select created_by into owner_id from classes where id = p_class;
  if owner_id is distinct from auth.uid() then
    raise exception 'only the class organizer can choose the free class' using errcode = '42501';
  end if;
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
  if exists (select 1 from pairing_members where pairing_id = target_pod and user_id = auth.uid()) then
    return target_pod;
  end if;
  select role into my_role from class_memberships where class_id = target_class and user_id = auth.uid();
  if my_role = 'organizer' then
    raise exception 'organizers are not in pods' using errcode = 'SP003';
  end if;
  if my_role is null and private.class_plan_now(target_class) is null then
    raise exception 'this class is not taking new students' using errcode = 'SP021';
  end if;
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
  insert into pairing_members (pairing_id, user_id) values (target_pod, auth.uid());
  delete from pod_invitations
  where class_id = target_class and invitee_id = auth.uid() and status = 'pending';
  return target_pod;
end;
$$;
revoke execute on function public.join_class_by_code(text) from public, anon;
grant execute on function public.join_class_by_code(text) to authenticated;
revoke execute on function public.join_pod_by_code(text) from public, anon;
grant execute on function public.join_pod_by_code(text) to authenticated;
create table private.payments (
  id                uuid primary key default gen_random_uuid(),
  stripe_session_id text not null
    constraint payments_session_unique unique
    constraint payments_session_format check (stripe_session_id ~ '^cs_[A-Za-z0-9_]{1,200}$'),
  payment_intent    text
    constraint payments_intent_format check (payment_intent is null or payment_intent ~ '^pi_[A-Za-z0-9_]{1,200}$'),
  class_id          uuid references public.classes(id) on delete set null,
  organizer_id      uuid references public.profiles(id) on delete set null,
  term_start        date not null,
  amount            integer not null constraint payments_amount check (amount >= 0),
  currency          text not null constraint payments_currency check (currency ~ '^[a-z]{3}$'),
  outcome           text not null
    constraint payments_outcome check (outcome in ('recorded', 'already_covered', 'not_granted')),
  paid_at           timestamptz not null default now()
);
alter table private.payments enable row level security;
revoke all on private.payments from public, anon, authenticated;
create or replace function public.record_class_payment(
  p_session_id text,
  p_payment_intent text,
  p_class uuid,
  p_term_start date,
  p_amount integer,
  p_currency text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  this_term date := public.term_start(public.tokyo_today());
  next_term date := public.term_start((this_term + interval '6 months')::date);
  owner_id uuid;
  class_exists boolean;
  result text;
  new_id uuid;
  added integer;
begin
  if p_session_id is null or p_class is null or p_term_start is null or p_amount is null or p_currency is null then
    raise exception 'payment fields missing' using errcode = '22004';
  end if;
  select true, c.created_by into class_exists, owner_id from public.classes c where c.id = p_class;
  class_exists := coalesce(class_exists, false);
  if not class_exists then
    result := 'not_granted';
  elsif lower(p_currency) <> 'jpy' or p_amount < 3000
     or p_term_start not in (this_term, next_term) then
    result := 'not_granted';
  elsif exists (
    select 1 from public.class_plans cp
    where cp.class_id = p_class and cp.term_start = p_term_start
  ) then
    result := 'already_covered';
  else
    result := 'recorded';
  end if;
  insert into private.payments
    (stripe_session_id, payment_intent, class_id, organizer_id, term_start, amount, currency, outcome)
  values
    (p_session_id, p_payment_intent,
     case when class_exists then p_class end,
     owner_id, p_term_start, p_amount, lower(p_currency), result)
  on conflict (stripe_session_id) do nothing
  returning id into new_id;
  if new_id is null then
    return 'duplicate';
  end if;
  if result = 'recorded' then
    insert into public.class_plans (class_id, organizer_id, term_start, kind)
    values (p_class, owner_id, p_term_start, 'paid')
    on conflict (class_id, term_start) do nothing;
    get diagnostics added = row_count;
    if added = 0 then
      result := 'already_covered';
      update private.payments set outcome = result where id = new_id;
    end if;
  end if;
  return result;
end;
$$;
revoke execute on function public.record_class_payment(text, text, uuid, date, integer, text) from public, anon, authenticated;
grant execute on function public.record_class_payment(text, text, uuid, date, integer, text) to service_role;
do $$
begin
  if to_regclass('public.class_plans') is null then
    raise exception '0059 needs 0057 (class plans): apply 0057 first';
  end if;
end $$;
alter table public.profiles
  add column organizer_since timestamptz;
create or replace function public.become_organizer()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  update public.profiles p
     set can_create_classes = true,
         organizer_since = coalesce(p.organizer_since, now())
   where p.id = auth.uid()
     and not p.can_create_classes;
end;
$$;
revoke all on function public.become_organizer() from public, anon;
grant execute on function public.become_organizer() to authenticated;
select 'rls_class_plans';
savepoint one_test;
insert into auth.users (id, email, aud, role)
select ('00000000-0000-4000-8000-0000000057' || lpad(to_hex(n), 2, '0'))::uuid,
       'rls-test-cp' || n || '@andrew.ac.jp', 'authenticated', 'authenticated'
from generate_series(1, 8) n;
update public.profiles set can_create_classes = true
where id in ('00000000-0000-4000-8000-000000005701',
             '00000000-0000-4000-8000-000000005702',
             '00000000-0000-4000-8000-000000005703');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000057c1a1', 'RLS test class K', 'Test', 'test', '00000000-0000-4000-8000-000000005701');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000057c1a2', 'RLS test class L', 'Test', 'test', '00000000-0000-4000-8000-000000005701');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000057c1a3', 'RLS test class M0', 'Test', 'test', '00000000-0000-4000-8000-000000005702'),
  ('00000000-0000-4000-8000-00000057c1a4', 'RLS test class M', 'Test', 'test', '00000000-0000-4000-8000-000000005702');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000057c1a5', 'RLS test class N1', 'Test', 'test', '00000000-0000-4000-8000-000000005703');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000057c1a6', 'RLS test class N2', 'Test', 'test', '00000000-0000-4000-8000-000000005703');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-000000005701', '00000000-0000-4000-8000-00000057c1a1', 'organizer'),
  ('00000000-0000-4000-8000-000000005701', '00000000-0000-4000-8000-00000057c1a2', 'organizer'),
  ('00000000-0000-4000-8000-000000005702', '00000000-0000-4000-8000-00000057c1a3', 'organizer'),
  ('00000000-0000-4000-8000-000000005702', '00000000-0000-4000-8000-00000057c1a4', 'organizer'),
  ('00000000-0000-4000-8000-000000005703', '00000000-0000-4000-8000-00000057c1a5', 'organizer'),
  ('00000000-0000-4000-8000-000000005703', '00000000-0000-4000-8000-00000057c1a6', 'organizer')
on conflict (user_id, class_id) do nothing;
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-000000005705', '00000000-0000-4000-8000-00000057c1a2', 'student'),
  ('00000000-0000-4000-8000-000000005707', '00000000-0000-4000-8000-00000057c1a2', 'student');
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000057aa', '00000000-0000-4000-8000-00000057c1a2');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000057aa', '00000000-0000-4000-8000-000000005705');
select set_config('rls.k_code', (select join_code from public.classes where id = '00000000-0000-4000-8000-00000057c1a1'), true);
select set_config('rls.l_code', (select join_code from public.classes where id = '00000000-0000-4000-8000-00000057c1a2'), true);
select set_config('rls.m_code', (select join_code from public.classes where id = '00000000-0000-4000-8000-00000057c1a4'), true);
select set_config('rls.tl_code', (select code from public.pod_join_codes where pod_id = '00000000-0000-4000-8000-0000000057aa'), true);
do $$
begin
  if public.term_start(date '2026-12-18') <> date '2026-10-01'
     or public.term_start(date '2027-01-05') <> date '2026-10-01'
     or public.term_start(date '2027-03-31') <> date '2026-10-01'
     or public.term_start(date '2027-04-01') <> date '2027-04-01'
     or public.term_start(date '2027-09-30') <> date '2027-04-01'
     or public.term_start(date '2027-10-01') <> date '2027-10-01' then
    raise exception 'FAIL: term_start is wrong';
  end if;
  if public.term_end(date '2026-10-01') <> date '2027-03-31'
     or public.term_end(date '2027-04-01') <> date '2027-09-30' then
    raise exception 'FAIL: term_end is wrong';
  end if;
  if (select kind from public.class_plans where class_id = '00000000-0000-4000-8000-00000057c1a1') is distinct from 'free' then
    raise exception 'FAIL: O''s first new class should take the free class';
  end if;
  if exists (select 1 from public.class_plans where class_id = '00000000-0000-4000-8000-00000057c1a2') then
    raise exception 'FAIL: O''s second class should have no plan';
  end if;
  begin
    insert into public.class_plans (class_id, organizer_id, term_start, kind)
    values ('00000000-0000-4000-8000-00000057c1a2', '00000000-0000-4000-8000-000000005701',
            public.term_start(public.tokyo_today()), 'free');
    raise exception 'FAIL: a second free class for O in one term';
  exception when unique_violation then null;
  end;
  begin
    insert into public.class_plans (class_id, term_start, kind)
    values ('00000000-0000-4000-8000-00000057c1a2', date '2027-01-01', 'invoice');
    raise exception 'FAIL: a term must start on 1 April or 1 October';
  exception when check_violation then null;
  end;
end $$;
do $$
begin
  if public.term_start(public.tokyo_today()) = date '2026-10-01' and exists (
    select 1 from public.classes c
    where c.created_at < (select min(created_at) from public.class_plans where kind = 'legacy') + interval '1 second'
      and c.name not like 'RLS test class %'
      and not exists (select 1 from public.class_plans cp where cp.class_id = c.id)
  ) then
    raise exception 'FAIL: a class from before 0057 has no plan';
  end if;
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000005704","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if public.join_class_by_code(current_setting('rls.k_code')) is distinct from '00000000-0000-4000-8000-00000057c1a1'::uuid then
    raise exception 'FAIL: S1 should join K (free plan)';
  end if;
  begin
    perform public.join_class_by_code(current_setting('rls.l_code'));
    raise exception 'FAIL: S1 joined L, which has no plan';
  exception when sqlstate 'SP021' then null;
  end;
  begin
    perform public.join_pod_by_code(current_setting('rls.tl_code'));
    raise exception 'FAIL: S1 joined L through a team code';
  exception when sqlstate 'SP021' then null;
  end;
  if exists (select 1 from public.class_plans) then
    raise exception 'FAIL: a student can read class plans';
  end if;
  if exists (select 1 from public.class_plan_status('00000000-0000-4000-8000-00000057c1a1')) then
    raise exception 'FAIL: a student got a plan status';
  end if;
  begin
    perform public.use_free_class('00000000-0000-4000-8000-00000057c1a2');
    raise exception 'FAIL: a student chose a free class';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000005707","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if public.join_pod_by_code(current_setting('rls.tl_code')) is distinct from '00000000-0000-4000-8000-0000000057aa'::uuid then
    raise exception 'FAIL: S4, already in L, should join team TL';
  end if;
  if public.join_class_by_code(current_setting('rls.l_code')) is distinct from '00000000-0000-4000-8000-00000057c1a2'::uuid then
    raise exception 'FAIL: a member re-entering L''s code should get L back';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000005701","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  st record;
begin
  select * into st from public.class_plan_status('00000000-0000-4000-8000-00000057c1a1');
  if st.kind is distinct from 'free' or st.covered_until is distinct from public.term_end(st.term_start)
     or st.free_available then
    raise exception 'FAIL: K''s status should be free, to the end of the term, free class used';
  end if;
  select * into st from public.class_plan_status('00000000-0000-4000-8000-00000057c1a2');
  if st.kind is not null or st.covered_until is not null or st.free_available then
    raise exception 'FAIL: L''s status should be no plan, free class used';
  end if;
  if (select count(*) from public.class_plans) <> 1 then
    raise exception 'FAIL: O should read exactly K''s plan';
  end if;
  begin
    perform public.use_free_class('00000000-0000-4000-8000-00000057c1a2');
    raise exception 'FAIL: O used the free class twice in a term';
  exception when sqlstate 'SP022' then null;
  end;
  begin
    insert into public.class_plans (class_id, term_start, kind)
    values ('00000000-0000-4000-8000-00000057c1a2', public.term_start(public.tokyo_today()), 'paid');
    raise exception 'FAIL: an organizer wrote a plan';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.class_plans set kind = 'paid' where class_id = '00000000-0000-4000-8000-00000057c1a1';
    raise exception 'FAIL: an organizer changed a plan';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.use_free_class('00000000-0000-4000-8000-00000057c1a5');
    raise exception 'FAIL: O chose the free class for R''s class';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
insert into public.class_plans (class_id, organizer_id, term_start, kind)
select id, created_by, public.term_start(public.tokyo_today()), 'invoice'
from public.classes where id = '00000000-0000-4000-8000-00000057c1a2';
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000005706","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if public.join_pod_by_code(current_setting('rls.tl_code')) is distinct from '00000000-0000-4000-8000-0000000057aa'::uuid then
    raise exception 'FAIL: S3 should join TL once L is paid by invoice';
  end if;
end $$;
reset role;
insert into private.organizer_licenses (user_id, valid_until, note)
values ('00000000-0000-4000-8000-000000005702', public.tokyo_today() - 1, 'rls test, expired');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000005704","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    perform public.join_class_by_code(current_setting('rls.m_code'));
    raise exception 'FAIL: an expired license let S1 into M';
  exception when sqlstate 'SP021' then null;
  end;
end $$;
reset role;
update private.organizer_licenses set valid_until = public.tokyo_today() + 30
where user_id = '00000000-0000-4000-8000-000000005702';
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000005704","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if public.join_class_by_code(current_setting('rls.m_code')) is distinct from '00000000-0000-4000-8000-00000057c1a4'::uuid then
    raise exception 'FAIL: S1 should join M under P''s license';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000005702","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  st record;
begin
  select * into st from public.class_plan_status('00000000-0000-4000-8000-00000057c1a4');
  if st.kind is distinct from 'license' or st.covered_until is distinct from public.tokyo_today() + 30 then
    raise exception 'FAIL: M''s status should be the license, until its last day';
  end if;
  begin
    perform 1 from private.organizer_licenses;
    raise exception 'FAIL: an organizer read the licenses table';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
update public.class_plans set kind = 'invoice' where class_id = '00000000-0000-4000-8000-00000057c1a5';
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000005703","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  st record;
begin
  select * into st from public.class_plan_status('00000000-0000-4000-8000-00000057c1a6');
  if st.kind is not null or not st.free_available then
    raise exception 'FAIL: N2 should have no plan with R''s free class available';
  end if;
  perform public.use_free_class('00000000-0000-4000-8000-00000057c1a6');
  perform public.use_free_class('00000000-0000-4000-8000-00000057c1a6');
  select * into st from public.class_plan_status('00000000-0000-4000-8000-00000057c1a6');
  if st.kind is distinct from 'free' or st.free_available then
    raise exception 'FAIL: N2 should now be R''s free class';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000005708","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.class_plans)
     or exists (select 1 from public.class_plan_status('00000000-0000-4000-8000-00000057c1a1')) then
    raise exception 'FAIL: an outsider saw a plan';
  end if;
  begin
    perform public.use_free_class('00000000-0000-4000-8000-00000057c1a2');
    raise exception 'FAIL: an outsider chose a free class';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role anon;
do $$
begin
  begin
    perform 1 from public.class_plans;
    raise exception 'FAIL: anon read class_plans';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.class_plan_status('00000000-0000-4000-8000-00000057c1a1');
    raise exception 'FAIL: anon called class_plan_status';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
rollback to savepoint one_test;
select 'rls_class_payments';
savepoint one_test;
insert into auth.users (id, email, aud, role)
select ('00000000-0000-4000-8000-0000000058' || lpad(to_hex(n), 2, '0'))::uuid,
       'rls-test-pay' || n || '@andrew.ac.jp', 'authenticated', 'authenticated'
from generate_series(1, 3) n;
update public.profiles set can_create_classes = true where id = '00000000-0000-4000-8000-000000005801';
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000058c1a1', 'RLS test class K', 'Test', 'test', '00000000-0000-4000-8000-000000005801');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000058c1a2', 'RLS test class L', 'Test', 'test', '00000000-0000-4000-8000-000000005801');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-000000005801', '00000000-0000-4000-8000-00000058c1a1', 'organizer'),
  ('00000000-0000-4000-8000-000000005801', '00000000-0000-4000-8000-00000058c1a2', 'organizer')
on conflict (user_id, class_id) do nothing;
select set_config('rls.l_code', (select join_code from public.classes where id = '00000000-0000-4000-8000-00000058c1a2'), true);
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000005801","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    perform public.record_class_payment('cs_test_forged', null, '00000000-0000-4000-8000-00000058c1a2',
      public.term_start(public.tokyo_today()), 3000, 'jpy');
    raise exception 'FAIL: the organizer recorded a payment';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from private.payments;
    raise exception 'FAIL: the organizer read the ledger';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role anon;
do $$
begin
  begin
    perform public.record_class_payment('cs_test_forged', null, '00000000-0000-4000-8000-00000058c1a2',
      public.term_start(public.tokyo_today()), 3000, 'jpy');
    raise exception 'FAIL: anon recorded a payment';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role service_role;
do $$
declare
  term date := public.term_start(public.tokyo_today());
  l constant uuid := '00000000-0000-4000-8000-00000058c1a2';
  k constant uuid := '00000000-0000-4000-8000-00000058c1a1';
begin
  if public.record_class_payment('cs_test_low', 'pi_test_low', l, term, 2999, 'jpy') <> 'not_granted' then
    raise exception 'FAIL: ¥2,999 should not buy a plan';
  end if;
  if public.record_class_payment('cs_test_usd', 'pi_test_usd', l, term, 3000, 'usd') <> 'not_granted' then
    raise exception 'FAIL: a payment in USD should not buy a plan';
  end if;
  if public.record_class_payment('cs_test_old', 'pi_test_old', l, (term - interval '6 months')::date, 3000, 'jpy') <> 'not_granted' then
    raise exception 'FAIL: a past term should not be bought';
  end if;
  if public.record_class_payment('cs_test_gone', null, '00000000-0000-4000-8000-0000000058ff', term, 3000, 'jpy') <> 'not_granted' then
    raise exception 'FAIL: a class that does not exist should not be bought';
  end if;
  if public.record_class_payment('cs_test_free', 'pi_test_free', k, term, 3000, 'jpy') <> 'already_covered' then
    raise exception 'FAIL: K is on its free class: already_covered';
  end if;
  if public.record_class_payment('cs_test_ok', 'pi_test_ok', l, term, 3000, 'JPY') <> 'recorded' then
    raise exception 'FAIL: a paid ¥3,000 session should be recorded';
  end if;
  if public.record_class_payment('cs_test_ok', 'pi_test_ok', l, term, 3000, 'jpy') <> 'duplicate' then
    raise exception 'FAIL: the same session again should be a duplicate';
  end if;
  if public.record_class_payment('cs_test_next', 'pi_test_next', l, public.term_start((term + interval '6 months')::date), 3000, 'jpy') <> 'recorded' then
    raise exception 'FAIL: paying for the next term should be recorded';
  end if;
  begin
    perform public.record_class_payment('not_a_session', null, l, term, 3000, 'jpy');
    raise exception 'FAIL: a malformed session id was stored';
  exception when check_violation then null;
  end;
end $$;
reset role;
do $$
begin
  if (select kind from public.class_plans where class_id = '00000000-0000-4000-8000-00000058c1a2'
        and term_start = public.term_start(public.tokyo_today())) is distinct from 'paid' then
    raise exception 'FAIL: L should have a paid plan this term';
  end if;
  if (select count(*) from public.class_plans where class_id = '00000000-0000-4000-8000-00000058c1a2') <> 2 then
    raise exception 'FAIL: L should have this term and the next';
  end if;
  if (select count(*) from private.payments where stripe_session_id like 'cs_test_%'
        and class_id in ('00000000-0000-4000-8000-00000058c1a1', '00000000-0000-4000-8000-00000058c1a2')) <> 6 then
    raise exception 'FAIL: the ledger should keep six payments for K and L (no duplicate row)';
  end if;
  if (select class_id from private.payments where stripe_session_id = 'cs_test_gone') is not null then
    raise exception 'FAIL: a payment for an unknown class should keep no class id';
  end if;
  if (select count(*) from private.payments where stripe_session_id like 'cs_test_%' and outcome <> 'recorded') <> 5 then
    raise exception 'FAIL: five payments bought nothing (to refund)';
  end if;
  if (select count(*) from pg_constraint
      where conrelid = 'private.payments'::regclass and contype = 'f' and confdeltype = 'n') <> 2 then
    raise exception 'FAIL: both ledger foreign keys should be on delete set null';
  end if;
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000005802","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if public.join_class_by_code(current_setting('rls.l_code')) is distinct from '00000000-0000-4000-8000-00000058c1a2'::uuid then
    raise exception 'FAIL: S should join L once it is paid';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000005801","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if (select kind from public.class_plan_status('00000000-0000-4000-8000-00000058c1a2')) is distinct from 'paid' then
    raise exception 'FAIL: O should see L as paid';
  end if;
end $$;
reset role;
rollback to savepoint one_test;
select 'rls_team_join_code';
savepoint one_test;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000028a1', 'rls-test-ja@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000028c3', 'rls-test-jc@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000028d4', 'rls-test-jd@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000028e5', 'rls-test-jo@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000028f6', 'rls-test-jn@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000002811', 'rls-test-js1@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000002812', 'rls-test-js2@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000002813', 'rls-test-js3@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000028ee', 'rls-test-je@andrew.ac.jp', 'authenticated', 'authenticated');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000028c1a5', 'RLS test class K', 'Test', 'test',
   '00000000-0000-4000-8000-0000000028e5');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000028a1', '00000000-0000-4000-8000-00000028c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000028c3', '00000000-0000-4000-8000-00000028c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000028d4', '00000000-0000-4000-8000-00000028c1a5', 'student'),
  ('00000000-0000-4000-8000-000000002811', '00000000-0000-4000-8000-00000028c1a5', 'student'),
  ('00000000-0000-4000-8000-000000002812', '00000000-0000-4000-8000-00000028c1a5', 'student'),
  ('00000000-0000-4000-8000-000000002813', '00000000-0000-4000-8000-00000028c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000028ee', '00000000-0000-4000-8000-00000028c1a5', 'student'),
  ('00000000-0000-4000-8000-0000000028e5', '00000000-0000-4000-8000-00000028c1a5', 'organizer');
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000028f1', '00000000-0000-4000-8000-00000028c1a5'),
  ('00000000-0000-4000-8000-0000000028f2', '00000000-0000-4000-8000-00000028c1a5');
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000028f1', '00000000-0000-4000-8000-0000000028a1'),
  ('00000000-0000-4000-8000-0000000028f2', '00000000-0000-4000-8000-0000000028d4');
do $$
begin
  if (select count(*) from public.pod_join_codes
      where pod_id in ('00000000-0000-4000-8000-0000000028f1', '00000000-0000-4000-8000-0000000028f2')) <> 2 then
    raise exception 'FAIL: every new pod should get a join code';
  end if;
  if exists (select 1 from public.pod_join_codes where code !~ '^[A-HJKMNP-Z2-9]{8}$') then
    raise exception 'FAIL: a code is not 8 characters of the join alphabet';
  end if;
end $$;
select set_config('rls_test.f1_code',
  (select code from public.pod_join_codes where pod_id = '00000000-0000-4000-8000-0000000028f1'), true);
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000028a1","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  n integer;
begin
  select count(*) into n from public.pod_join_codes;
  if n <> 1 then raise exception 'FAIL: a member should read exactly their own pod''s code, got %', n; end if;
  begin
    insert into public.pod_join_codes (pod_id, code) values ('00000000-0000-4000-8000-0000000028f2', 'AAAAAAAA');
    raise exception 'FAIL: a client must not write codes';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.new_pod_join_code('00000000-0000-4000-8000-0000000028f2');
    raise exception 'FAIL: a non-member must not replace another pod''s code';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000028c3","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  r record;
  pod uuid;
begin
  if exists (select 1 from public.pod_join_codes) then
    raise exception 'FAIL: a classmate outside the pod must not read its code';
  end if;
  select * into r from public.pod_by_join_code(lower(current_setting('rls_test.f1_code')));
  if r.pod_id is distinct from '00000000-0000-4000-8000-0000000028f1' or r.member_count <> 1 or r.is_member or not r.in_class then
    raise exception 'FAIL: pod_by_join_code (lower case) gave %', r;
  end if;
  if exists (select 1 from public.pod_by_join_code('ZZZZZZZZ')) then
    raise exception 'FAIL: an unknown code must find nothing';
  end if;
  pod := public.join_pod_by_code(current_setting('rls_test.f1_code'));
  if pod is distinct from '00000000-0000-4000-8000-0000000028f1' then raise exception 'FAIL: join_pod_by_code returned %', pod; end if;
  perform public.join_pod_by_code(current_setting('rls_test.f1_code'));
  begin
    perform public.join_pod_by_code('ZZZZZZZZ');
    raise exception 'FAIL: an unknown code must be refused';
  exception when sqlstate 'SP015' then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000028f6","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  r record;
begin
  select * into r from public.pod_by_join_code(current_setting('rls_test.f1_code'));
  if r.in_class then raise exception 'FAIL: N is not in the class yet'; end if;
  perform public.join_pod_by_code(current_setting('rls_test.f1_code'));
end $$;
reset role;
do $$
begin
  if not exists (select 1 from public.class_memberships
                 where user_id = '00000000-0000-4000-8000-0000000028f6'
                   and class_id = '00000000-0000-4000-8000-00000028c1a5' and role = 'student') then
    raise exception 'FAIL: joining by team code should add the class membership as a student';
  end if;
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000028d4","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.join_pod_by_code(current_setting('rls_test.f1_code'));
  raise exception 'FAIL: a student already in a pod in this class must be refused';
exception when sqlstate 'SP002' then null;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000028e5","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if exists (select 1 from public.pod_join_codes) then
    raise exception 'FAIL: an organizer must not read pod codes';
  end if;
  perform public.join_pod_by_code(current_setting('rls_test.f1_code'));
  raise exception 'FAIL: an organizer must be refused';
exception when sqlstate 'SP003' then null;
end $$;
reset role;
insert into public.pairing_members (pairing_id, user_id) values
  ('00000000-0000-4000-8000-0000000028f1', '00000000-0000-4000-8000-000000002811'),
  ('00000000-0000-4000-8000-0000000028f1', '00000000-0000-4000-8000-000000002812'),
  ('00000000-0000-4000-8000-0000000028f1', '00000000-0000-4000-8000-000000002813');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000028ee","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.join_pod_by_code(current_setting('rls_test.f1_code'));
  raise exception 'FAIL: a full team (6) must refuse a new member';
exception when sqlstate 'SP014' then null;
end $$;
reset role;
set local role anon;
do $$
begin
  begin
    perform public.join_pod_by_code('ZZZZZZZZ');
    raise exception 'FAIL: anon must not run join_pod_by_code';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.pod_join_codes;
    raise exception 'FAIL: anon must not read pod_join_codes';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
rollback to savepoint one_test;
select 'rls_team_size_limit';
savepoint one_test;
insert into auth.users (id, email, aud, role)
select ('00000000-0000-4000-8000-0000000053' || lpad(to_hex(n), 2, '0'))::uuid,
       'rls-test-tl' || n || '@andrew.ac.jp', 'authenticated', 'authenticated'
from generate_series(1, 8) n;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000053e5', 'rls-test-tlo@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000053e6', 'rls-test-tlx@andrew.ac.jp', 'authenticated', 'authenticated');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000053c1a5', 'RLS test class K', 'Test', 'test', '00000000-0000-4000-8000-0000000053e5'),
  ('00000000-0000-4000-8000-00000053c1a6', 'RLS test class L', 'Test', 'test', '00000000-0000-4000-8000-0000000053e6');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000053e5', '00000000-0000-4000-8000-00000053c1a5', 'organizer'),
  ('00000000-0000-4000-8000-0000000053e6', '00000000-0000-4000-8000-00000053c1a6', 'organizer')
on conflict (user_id, class_id) do nothing;
insert into public.class_memberships (user_id, class_id, role)
select ('00000000-0000-4000-8000-0000000053' || lpad(to_hex(n), 2, '0'))::uuid,
       '00000000-0000-4000-8000-00000053c1a5', 'student'
from generate_series(1, 8) n;
insert into public.pairings (id, class_id) values
  ('00000000-0000-4000-8000-0000000053aa', '00000000-0000-4000-8000-00000053c1a5');
insert into public.pairing_members (pairing_id, user_id)
select '00000000-0000-4000-8000-0000000053aa'::uuid,
       ('00000000-0000-4000-8000-0000000053' || lpad(to_hex(n), 2, '0'))::uuid
from generate_series(1, 6) n;
select set_config('rls.ta_code',
  (select code from public.pod_join_codes where pod_id = '00000000-0000-4000-8000-0000000053aa'), true);
do $$
begin
  if (select team_size_limit from public.classes where id = '00000000-0000-4000-8000-00000053c1a5') <> 6 then
    raise exception 'FAIL: a class should start with a limit of 6';
  end if;
end $$;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000053e5","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  k  constant uuid := '00000000-0000-4000-8000-00000053c1a5';
  ta constant uuid := '00000000-0000-4000-8000-0000000053aa';
  s1 constant uuid := '00000000-0000-4000-8000-000000005301';
  s2 constant uuid := '00000000-0000-4000-8000-000000005302';
  s3 constant uuid := '00000000-0000-4000-8000-000000005303';
  s4 constant uuid := '00000000-0000-4000-8000-000000005304';
  s5 constant uuid := '00000000-0000-4000-8000-000000005305';
  s7 constant uuid := '00000000-0000-4000-8000-000000005307';
begin
  begin
    perform public.set_team_size_limit(k, 1);
    raise exception 'FAIL: a limit of 1 must be refused';
  exception when sqlstate 'SP017' then null;
  end;
  begin
    perform public.set_team_size_limit(k, 11);
    raise exception 'FAIL: a limit of 11 must be refused';
  exception when sqlstate 'SP017' then null;
  end;
  begin
    perform public.organizer_move_student(k, s7, ta);
    raise exception 'FAIL: moving into a team of 6 at limit 6 must be refused';
  exception when sqlstate 'SP014' then null;
  end;
  perform public.set_team_size_limit(k, 8);
  perform public.organizer_move_student(k, s7, ta);
  if (select count(*) from public.class_roster(k) where pod_id = ta) <> 7 then
    raise exception 'FAIL: at limit 8, TA should take a 7th member';
  end if;
  perform public.set_team_size_limit(k, 4);
  if (select count(*) from public.class_roster(k) where pod_id = ta) <> 7 then
    raise exception 'FAIL: lowering the limit must not remove anyone';
  end if;
  begin
    perform public.organizer_auto_split(k, 5);
    raise exception 'FAIL: auto-split above the limit must be refused';
  exception when sqlstate 'SP017' then null;
  end;
  begin
    perform public.organizer_create_team(k, null, array[s1, s2, s3, s4, s5]);
    raise exception 'FAIL: a new team above the limit must be refused';
  exception when sqlstate 'SP014' then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000005308","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if (select team_limit from public.pod_by_join_code(current_setting('rls.ta_code'))) <> 4 then
    raise exception 'FAIL: pod_by_join_code should return the class limit (4)';
  end if;
  begin
    perform public.join_pod_by_code(current_setting('rls.ta_code'));
    raise exception 'FAIL: joining a team over the limit must be refused';
  exception when sqlstate 'SP014' then null;
  end;
  begin
    perform public.set_team_size_limit('00000000-0000-4000-8000-00000053c1a5', 10);
    raise exception 'FAIL: a student must not change the limit';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.classes set team_size_limit = 10 where id = '00000000-0000-4000-8000-00000053c1a5';
  exception when insufficient_privilege then null;
  end;
  if (select team_size_limit from public.classes where id = '00000000-0000-4000-8000-00000053c1a5') <> 4 then
    raise exception 'FAIL: a direct update must not change the limit';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000053e6","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.set_team_size_limit('00000000-0000-4000-8000-00000053c1a5', 10);
  raise exception 'FAIL: another class''s organizer must not change K''s limit';
exception when insufficient_privilege then null;
end $$;
reset role;
set local role anon;
do $$
begin
  perform public.set_team_size_limit('00000000-0000-4000-8000-00000053c1a5', 10);
  raise exception 'FAIL: anon must not run set_team_size_limit';
exception when insufficient_privilege then null;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000053e5","role":"authenticated"}', true);
set local role authenticated;
select public.set_team_size_limit('00000000-0000-4000-8000-00000053c1a5', 10);
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000005308","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.join_pod_by_code(current_setting('rls.ta_code'));
  if not exists (select 1 from public.pairing_members
                 where pairing_id = '00000000-0000-4000-8000-0000000053aa'
                   and user_id = '00000000-0000-4000-8000-000000005308') then
    raise exception 'FAIL: at limit 10, S8 should join TA (8 members)';
  end if;
end $$;
reset role;
rollback to savepoint one_test;
select 'rls_organizer_tools';
savepoint one_test;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000036e5', 'rls-test-oo@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000036e6', 'rls-test-ox@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000003601', 'rls-test-os1@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000003602', 'rls-test-os2@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000003603', 'rls-test-os3@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000003604', 'rls-test-os4@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000003605', 'rls-test-os5@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000003606', 'rls-test-os6@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-000000003607', 'rls-test-os7@andrew.ac.jp', 'authenticated', 'authenticated');
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-00000036c1a5', 'RLS test class K', 'Test', 'test', '00000000-0000-4000-8000-0000000036e5'),
  ('00000000-0000-4000-8000-00000036c1a6', 'RLS test class L', 'Test', 'test', '00000000-0000-4000-8000-0000000036e6');
insert into public.class_memberships (user_id, class_id, role) values
  ('00000000-0000-4000-8000-0000000036e5', '00000000-0000-4000-8000-00000036c1a5', 'organizer'),
  ('00000000-0000-4000-8000-0000000036e6', '00000000-0000-4000-8000-00000036c1a6', 'organizer'),
  ('00000000-0000-4000-8000-000000003601', '00000000-0000-4000-8000-00000036c1a5', 'student'),
  ('00000000-0000-4000-8000-000000003602', '00000000-0000-4000-8000-00000036c1a5', 'student'),
  ('00000000-0000-4000-8000-000000003603', '00000000-0000-4000-8000-00000036c1a5', 'student'),
  ('00000000-0000-4000-8000-000000003604', '00000000-0000-4000-8000-00000036c1a5', 'student'),
  ('00000000-0000-4000-8000-000000003605', '00000000-0000-4000-8000-00000036c1a5', 'student'),
  ('00000000-0000-4000-8000-000000003606', '00000000-0000-4000-8000-00000036c1a5', 'student'),
  ('00000000-0000-4000-8000-000000003607', '00000000-0000-4000-8000-00000036c1a5', 'student');
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000036e5","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  k constant uuid := '00000000-0000-4000-8000-00000036c1a5';
  s1 constant uuid := '00000000-0000-4000-8000-000000003601';
  s2 constant uuid := '00000000-0000-4000-8000-000000003602';
  s3 constant uuid := '00000000-0000-4000-8000-000000003603';
  t1 uuid;
  t2 uuid;
  made integer;
  n integer;
begin
  select count(*) into n from public.class_roster(k);
  if n <> 7 then raise exception 'FAIL: the roster should list the 7 students (not the organizer), got %', n; end if;
  if exists (select 1 from public.class_roster(k) where pod_id is not null) then
    raise exception 'FAIL: nobody has a team yet';
  end if;
  if exists (select 1 from public.class_roster(k) where display_name is null) then
    raise exception 'FAIL: the roster should carry display names';
  end if;
  begin
    perform public.organizer_create_team(k, 'Empty', '{}');
    raise exception 'FAIL: a team with nobody must be refused';
  exception when sqlstate 'SP017' then null;
  end;
  t1 := public.organizer_create_team(k, '  Team Sakura ', array[s1, s2]);
  if (select name from public.pairings where id = t1) <> 'Team Sakura' then
    raise exception 'FAIL: the team name should be trimmed and saved';
  end if;
  if (select count(*) from public.class_roster(k) where pod_id = t1) <> 2 then
    raise exception 'FAIL: S1 and S2 should be in the new team';
  end if;
  t2 := public.organizer_create_team(k, null, array[s3]);
  perform public.organizer_move_student(k, s2, t2);
  if (select pod_id from public.class_roster(k) where user_id = s2) is distinct from t2 then
    raise exception 'FAIL: S2 should now be in team 2';
  end if;
  perform public.organizer_move_student(k, s3, null);
  if (select pod_id from public.class_roster(k) where user_id = s3) is not null then
    raise exception 'FAIL: S3 should have no team now';
  end if;
  perform public.organizer_move_student(k, s2, t1);
  if exists (select 1 from public.pairings where id = t2) then
    raise exception 'FAIL: an emptied team should be removed';
  end if;
  perform public.rename_team(t1, 'Sakura 2');
  begin
    perform public.organizer_auto_split(k, 7);
    raise exception 'FAIL: a team size of 7 must be refused';
  exception when sqlstate 'SP017' then null;
  end;
  made := public.organizer_auto_split(k, 2);
  if made <> 3 then raise exception 'FAIL: 5 students in teams of 2 should make 3 teams, got %', made; end if;
  if exists (select 1 from public.class_roster(k) where pod_id is null) then
    raise exception 'FAIL: everyone should have a team after auto-split';
  end if;
  if exists (select 1 from public.pairing_members pm join public.pairings p on p.id = pm.pairing_id
             where p.class_id = k group by pm.pairing_id having count(*) > 2) then
    raise exception 'FAIL: auto-split made a team bigger than 2';
  end if;
  if public.organizer_auto_split(k, 3) <> 0 then
    raise exception 'FAIL: with nobody waiting, auto-split makes no teams';
  end if;
  perform public.post_class_announcement(k, '  来週は中間発表です。 ');
  if (select body from public.class_announcements where class_id = k) <> '来週は中間発表です。' then
    raise exception 'FAIL: the announcement should be saved trimmed';
  end if;
  begin
    insert into public.class_announcements (class_id, body) values (k, 'direct');
    raise exception 'FAIL: a client must not insert announcements directly';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$
declare
  k constant uuid := '00000000-0000-4000-8000-00000036c1a5';
  t1 uuid := (select pod_id from public.class_roster('00000000-0000-4000-8000-00000036c1a5')
              where user_id = '00000000-0000-4000-8000-000000003601');
begin
  perform public.organizer_move_student(k, '00000000-0000-4000-8000-000000003603', t1);
  perform public.organizer_move_student(k, '00000000-0000-4000-8000-000000003604', t1);
  perform public.organizer_move_student(k, '00000000-0000-4000-8000-000000003605', t1);
  perform public.organizer_move_student(k, '00000000-0000-4000-8000-000000003606', t1);
  begin
    perform public.organizer_move_student(k, '00000000-0000-4000-8000-000000003607', t1);
    raise exception 'FAIL: a 7th member must be refused';
  exception when sqlstate 'SP014' then null;
  end;
  perform set_config('rls_test.t1', t1::text, true);
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000003601","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  k constant uuid := '00000000-0000-4000-8000-00000036c1a5';
begin
  if exists (select 1 from public.class_roster(k)) then
    raise exception 'FAIL: a student must not get the roster';
  end if;
  begin
    perform public.organizer_move_student(k, '00000000-0000-4000-8000-000000003602', null);
    raise exception 'FAIL: a student must not move others';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.organizer_auto_split(k, 2);
    raise exception 'FAIL: a student must not auto-split';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.post_class_announcement(k, 'hi');
    raise exception 'FAIL: a student must not post announcements';
  exception when insufficient_privilege then null;
  end;
  perform public.rename_team(current_setting('rls_test.t1')::uuid, 'Our team');
  if (select count(*) from public.class_announcements where class_id = k) <> 1 then
    raise exception 'FAIL: a student should read the class announcement';
  end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000003607","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  perform public.rename_team(current_setting('rls_test.t1')::uuid, 'Hijacked');
  raise exception 'FAIL: a student outside the team must not rename it';
exception when insufficient_privilege then null;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000036e6","role":"authenticated"}', true);
set local role authenticated;
do $$
declare
  k constant uuid := '00000000-0000-4000-8000-00000036c1a5';
begin
  if exists (select 1 from public.class_roster(k)) then
    raise exception 'FAIL: another class''s organizer must not get the roster';
  end if;
  if exists (select 1 from public.class_announcements where class_id = k) then
    raise exception 'FAIL: another class''s organizer must not read K''s announcements';
  end if;
  begin
    perform public.organizer_create_team(k, 'x', array['00000000-0000-4000-8000-000000003607'::uuid]);
    raise exception 'FAIL: another class''s organizer must not make teams in K';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.delete_class_announcement((select id from public.class_announcements limit 1));
    raise exception 'FAIL: X deleted an announcement';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role anon;
do $$
begin
  begin
    perform public.class_roster('00000000-0000-4000-8000-00000036c1a5');
    raise exception 'FAIL: anon must not run class_roster';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.class_announcements;
    raise exception 'FAIL: anon must not read announcements';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
rollback to savepoint one_test;
select 'rls_become_organizer';
savepoint one_test;
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000059a1', 'rls-test-bo1@andrew.ac.jp', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000059a2', 'rls-test-bo2@andrew.ac.jp', 'authenticated', 'authenticated');
do $$
begin
  if exists (select 1 from public.profiles
             where id in ('00000000-0000-4000-8000-0000000059a1', '00000000-0000-4000-8000-0000000059a2')
               and (can_create_classes or organizer_since is not null)) then
    raise exception 'FAIL: a new account should not be able to create classes';
  end if;
end $$;
set local role anon;
do $$
begin
  begin
    perform public.become_organizer();
    raise exception 'FAIL: anon should not call become_organizer()';
  exception when insufficient_privilege then
    null;
  end;
end $$;
reset role;
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000059a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    insert into public.classes (id, name, university, term, created_by) values
      ('00000000-0000-4000-8000-0000000059c1', 'RLS test class bo', 'U', '2026', '00000000-0000-4000-8000-0000000059a1');
    raise exception 'FAIL: a student should not create a class before become_organizer()';
  exception when insufficient_privilege then
    null;
  end;
  begin
    update public.profiles set can_create_classes = true where id = '00000000-0000-4000-8000-0000000059a1';
    raise exception 'FAIL: a student should not set can_create_classes directly';
  exception when insufficient_privilege then
    null;
  end;
  begin
    update public.profiles set organizer_since = now() where id = '00000000-0000-4000-8000-0000000059a1';
    raise exception 'FAIL: a student should not set organizer_since directly';
  exception when insufficient_privilege then
    null;
  end;
end $$;
select public.become_organizer();
insert into public.classes (id, name, university, term, created_by) values
  ('00000000-0000-4000-8000-0000000059c1', 'RLS test class bo', 'U', '2026', '00000000-0000-4000-8000-0000000059a1');
reset role;
do $$
declare
  first_since timestamptz;
begin
  select organizer_since into first_since from public.profiles where id = '00000000-0000-4000-8000-0000000059a1';
  if first_since is null then
    raise exception 'FAIL: become_organizer() should stamp organizer_since';
  end if;
  if not exists (select 1 from public.class_memberships
                 where class_id = '00000000-0000-4000-8000-0000000059c1'
                   and user_id = '00000000-0000-4000-8000-0000000059a1' and role = 'organizer') then
    raise exception 'FAIL: the new teacher should be the organizer of their class';
  end if;
  if not exists (select 1 from public.class_plans
                 where class_id = '00000000-0000-4000-8000-0000000059c1' and kind = 'free') then
    raise exception 'FAIL: a self-made teacher''s first class should use their free class';
  end if;
  if exists (select 1 from public.profiles
             where id = '00000000-0000-4000-8000-0000000059a2' and (can_create_classes or organizer_since is not null)) then
    raise exception 'FAIL: become_organizer() should change only the caller';
  end if;
end $$;
update public.profiles set organizer_since = '2026-01-01T00:00:00Z' where id = '00000000-0000-4000-8000-0000000059a1';
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000059a1","role":"authenticated"}', true);
set local role authenticated;
select public.become_organizer();
reset role;
do $$
begin
  if (select organizer_since from public.profiles where id = '00000000-0000-4000-8000-0000000059a1')
     <> '2026-01-01T00:00:00Z'::timestamptz then
    raise exception 'FAIL: a second become_organizer() should not move organizer_since';
  end if;
end $$;
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    perform public.become_organizer();
    raise exception 'FAIL: become_organizer() without a user should be refused';
  exception when insufficient_privilege then
    null;
  end;
end $$;
reset role;
rollback to savepoint one_test;
select 'dry run passed: 0057 + 0058 + 0059 with 6 tests' as result;
rollback;
