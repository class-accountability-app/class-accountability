-- =============================================================================
-- 0058_class_payments.sql — card payments for the class plan (needs 0057)
-- =============================================================================
--
-- A teacher pays ¥3,000 for one class and semester on Stripe Checkout. Stripe
-- then calls our Edge Function stripe-webhook, which checks Stripe's signature
-- and calls record_class_payment() with the service role. Nothing else can
-- write a payment or a paid plan.
--
-- - private.payments: the accounting ledger (kept 7 years, so it does not
--   cascade: class_id and organizer_id become null when the class or the
--   account goes). Stripe's ids, the class and term, the amount and currency
--   and when it was paid. No card data and no email: Stripe keeps those.
--   RLS on, no grants.
-- - record_class_payment(): service_role only. Writes the ledger row once per
--   Checkout Session (a resent webhook returns 'duplicate'), then gives the
--   class a `paid` plan for that term when
--     the currency is jpy and the amount is at least ¥3,000,
--     the class still exists,
--     the term is the current or the next one,
--     and the class has no plan for that term yet.
--   Otherwise the payment is kept in the ledger and no plan is added
--   ('already_covered' or 'not_granted'): the owner refunds it in Stripe.
--
-- Owner's SQL: payments that bought nothing (refund these in Stripe)
--   select p.* from private.payments p where p.outcome <> 'recorded';
--
-- Test: supabase/tests/rls_class_payments.sql.
-- =============================================================================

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

  -- Stripe sent this session before: nothing more to do.
  if new_id is null then
    return 'duplicate';
  end if;

  if result = 'recorded' then
    insert into public.class_plans (class_id, organizer_id, term_start, kind)
    values (p_class, owner_id, p_term_start, 'paid')
    on conflict (class_id, term_start) do nothing;
    get diagnostics added = row_count;
    -- The free class was put on it a moment ago: keep the payment, refund it.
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
