-- =============================================================================
-- 0055_signed_call_timeout.sql — wait up to 30 s for the Edge Functions
-- (the author's choice of 2026-12-17)
-- =============================================================================
--
-- The database calls the two Edge Functions with pg_net through
-- private.call_push_function (0018: send-nudge-push) and
-- private.call_signed_function (0026: sync-google-progress, and pushes since
-- 0025). Both gave up waiting after 5 s. The Google sync sometimes takes
-- 5–9.5 s, so pg_net logged "Timeout of 5000 ms reached" in
-- net._http_response although the function itself ran to the end and
-- answered 204 (seen in the function logs on 2026-11-27). Nothing was lost;
-- the log was only noisy.
--
-- Both functions are re-created exactly as before except
-- timeout_milliseconds := 30000. pg_net sends after the transaction commits
-- and waits in its own background worker, so a longer wait never holds up a
-- trigger, a cron job or a student's request. Same signature, same HMAC
-- signing (the secret never goes in a request), same grants.
--
-- Test: supabase/tests/rls_signed_call_timeout.sql.
-- =============================================================================

create or replace function private.call_push_function(payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  fn_url text;
  secret text;
  ts text;
begin
  select decrypted_secret into fn_url from vault.decrypted_secrets where name = 'push_function_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'push_webhook_secret';

  if fn_url is null or secret is null then
    return;  -- not configured here: no push, the nudge is still saved
  end if;

  ts := floor(extract(epoch from clock_timestamp()))::bigint::text;

  perform net.http_post(
    url := fn_url,
    body := payload,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-push-timestamp', ts,
      'x-push-signature', encode(extensions.hmac(ts || '.' || payload::text, secret, 'sha256'), 'hex')
    ),
    timeout_milliseconds := 30000
  );
end;
$$;

revoke execute on function private.call_push_function(jsonb) from public, anon, authenticated;

create or replace function private.call_signed_function(p_url_name text, payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  fn_url text;
  secret text;
  ts text;
begin
  select decrypted_secret into fn_url from vault.decrypted_secrets where name = p_url_name;
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'push_webhook_secret';
  if fn_url is null or secret is null then
    return;  -- not configured here: nothing is sent
  end if;
  ts := floor(extract(epoch from clock_timestamp()))::bigint::text;
  perform net.http_post(
    url := fn_url,
    body := payload,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-push-timestamp', ts,
      'x-push-signature', encode(extensions.hmac(ts || '.' || payload::text, secret, 'sha256'), 'hex')
    ),
    timeout_milliseconds := 30000
  );
end;
$$;

revoke execute on function private.call_signed_function(text, jsonb) from public, anon, authenticated;
