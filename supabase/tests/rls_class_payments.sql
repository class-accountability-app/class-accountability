-- =============================================================================
-- rls_class_payments.sql — tests for 0058 (card payments; needs 0057)
-- =============================================================================
-- ONE transaction that ends in ROLLBACK, like the other files here.
-- Success is the final row: result = 'all RLS tests passed'.
--
-- Cast (all @andrew.ac.jp): O organizer of K (free) and L (no plan);
-- S a student who wants to join L; X an outsider.
-- No DELETE anywhere (dry-run rule): the ledger's "set null" is checked in
-- the catalog.
-- =============================================================================

begin;

insert into auth.users (id, email, aud, role)
select ('00000000-0000-4000-8000-0000000058' || lpad(to_hex(n), 2, '0'))::uuid,
       'rls-test-pay' || n || '@andrew.ac.jp', 'authenticated', 'authenticated'
from generate_series(1, 3) n;
-- 01 O, 02 S, 03 X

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

-- =============================================================================
-- Nobody but service_role records a payment or reads the ledger
-- =============================================================================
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

-- =============================================================================
-- As service_role (the webhook): the outcomes
-- =============================================================================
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
  -- The ledger outlives the class and the account (accounting records).
  if (select count(*) from pg_constraint
      where conrelid = 'private.payments'::regclass and contype = 'f' and confdeltype = 'n') <> 2 then
    raise exception 'FAIL: both ledger foreign keys should be on delete set null';
  end if;
end $$;

-- =============================================================================
-- As S: L, now paid, takes a new student
-- =============================================================================
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000005802","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  if public.join_class_by_code(current_setting('rls.l_code')) is distinct from '00000000-0000-4000-8000-00000058c1a2'::uuid then
    raise exception 'FAIL: S should join L once it is paid';
  end if;
end $$;

-- As O: the card says paid.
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
select 'all RLS tests passed' as result;

rollback;
