-- =============================================================================
-- rls_signed_call_timeout.sql — tests for 0055 (wait up to 30 s for the
-- Edge Functions)
-- =============================================================================
-- ONE transaction that ends in ROLLBACK, like the other files here.
-- Success is the final row: result = 'all RLS tests passed'.
-- Nothing is sent: the calls below are refused before pg_net is reached.
-- =============================================================================

begin;

-- Both signed calls wait 30 s, and the old 5 s is gone.
do $$
declare
  fn text;
  def text;
begin
  foreach fn in array array['call_push_function', 'call_signed_function'] loop
    select pg_get_functiondef(p.oid) into def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname = fn;
    if def is null then
      raise exception 'FAIL: private.% is missing', fn;
    end if;
    if position('timeout_milliseconds := 30000' in def) = 0 or position('5000)' in def) > 0
       or position(':= 5000' in def) > 0 then
      raise exception 'FAIL: private.% should wait 30000 ms', fn;
    end if;
    -- Still signed, never carrying the secret itself.
    if position('x-push-signature' in def) = 0 then
      raise exception 'FAIL: private.% should still sign its requests', fn;
    end if;
  end loop;
end $$;

-- A signed-in student can run neither.
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-0000000055a1","role":"authenticated"}', true);
set local role authenticated;
do $$
begin
  begin
    perform private.call_push_function('{}'::jsonb);
    raise exception 'FAIL: authenticated must not run private.call_push_function';
  exception when insufficient_privilege then null;
  end;
  begin
    perform private.call_signed_function('push_function_url', '{}'::jsonb);
    raise exception 'FAIL: authenticated must not run private.call_signed_function';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Nor can anyone logged out.
reset role;
set local role anon;
do $$
begin
  begin
    perform private.call_signed_function('push_function_url', '{}'::jsonb);
    raise exception 'FAIL: anon must not run private.call_signed_function';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
select 'all RLS tests passed' as result;

rollback;
