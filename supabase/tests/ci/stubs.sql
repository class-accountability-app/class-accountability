-- =============================================================================
-- stubs.sql — stand-ins for what Supabase provides, for scripts/test-rls.sh
-- =============================================================================
-- NEVER run this on the live project. It prepares an empty, throwaway Postgres
-- so that the migrations and the RLS tests run there as they do on Supabase:
-- the same roles, the same default grants, and just enough of the auth, vault,
-- net, cron and realtime schemas for this app. Checked against the live
-- project's catalog on 2026-12-24 (Postgres 17.6).
--
-- What matters for the tests:
--   * `postgres` owns our tables and functions but is NOT a superuser (it only
--     bypasses RLS), so a grant the migrations forget fails here too;
--   * new public tables, functions and sequences are granted to anon and
--     authenticated by default, so a missing `revoke` or missing RLS shows;
--   * net.http_post only queues the request: nothing is ever sent.
-- What it doesn't imitate: sending email, Realtime's server, pg_cron running
-- the jobs, and the columns of auth.* that the app never uses.
--
-- Run as the superuser supabase_admin, in a new database owned by postgres.
-- =============================================================================

-- --- Roles (cluster-wide, so they may be left from an earlier run) -----------

do $$
declare
  r text;
begin
  foreach r in array array['anon', 'authenticated', 'supabase_auth_admin', 'supabase_realtime_admin'] loop
    if not exists (select 1 from pg_roles where rolname = r) then
      execute format('create role %I nologin', r);
    end if;
  end loop;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
  if (select rolsuper from pg_roles where rolname = 'postgres') then
    raise exception 'postgres must not be a superuser here (Supabase''s isn''t)';
  end if;
end $$;

grant anon, authenticated, service_role to postgres;
-- Supabase lets postgres write policies on realtime.messages through an
-- extension of its own; membership of the owning role does the same here.
grant supabase_realtime_admin to postgres;

-- --- Schemas and default grants ----------------------------------------------

create schema auth;
create schema extensions authorization postgres;
create schema vault;
create schema net;
create schema cron;
create schema realtime;

grant usage on schema public, extensions, auth, realtime, net to postgres, anon, authenticated, service_role;
grant usage on schema vault, cron to postgres;
grant usage on schema vault to service_role;

create extension pgcrypto schema extensions;
alter role postgres set search_path = "$user", public, extensions;

alter default privileges for role postgres in schema public
  grant all on tables to anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant all on functions to anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant all on sequences to anon, authenticated, service_role;

-- --- auth --------------------------------------------------------------------

create table auth.users (
  id uuid primary key,
  aud text,
  role text,
  email text unique,
  email_confirmed_at timestamptz,
  last_sign_in_at timestamptz,
  raw_app_meta_data jsonb,
  raw_user_meta_data jsonb,
  created_at timestamptz default now()
);
create table auth.identities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade
);
create table auth.sessions (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade
);
-- No foreign key to auth.users, as on Supabase: that is why 0017 exists.
create table auth.flow_state (
  id uuid primary key,
  user_id uuid,
  provider_type text not null,
  authentication_method text not null
);
alter table auth.users enable row level security;
alter table auth.identities enable row level security;
alter table auth.sessions enable row level security;
alter table auth.flow_state enable row level security;
alter table auth.users owner to supabase_auth_admin;
alter table auth.identities owner to supabase_auth_admin;
alter table auth.sessions owner to supabase_auth_admin;
alter table auth.flow_state owner to supabase_auth_admin;
grant usage on schema auth to supabase_auth_admin;
grant all on all tables in schema auth to postgres;

create function auth.jwt() returns jsonb language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true), '')::jsonb
$$;
create function auth.uid() returns uuid language sql stable as $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;
create function auth.role() returns text language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'
$$;

-- --- vault: made-up values, so the signing code runs --------------------------

create table vault.secrets_stub (name text primary key, secret text not null);
insert into vault.secrets_stub values
  ('push_webhook_secret', 'not-a-secret-rls-tests-only'),
  ('push_function_url', 'http://functions.invalid/send-nudge-push'),
  ('google_sync_function_url', 'http://functions.invalid/sync-google-progress');
create view vault.decrypted_secrets as
  select name, secret as decrypted_secret from vault.secrets_stub;
grant select on vault.decrypted_secrets to postgres, service_role;
-- So a test can take a secret away (rls_system_health.sql).
grant select, delete on vault.secrets_stub to postgres;

-- --- net (pg_net): the request is queued and stays there ----------------------
-- Supabase leaves the queue open to PUBLIC; so does this.

create table net.http_request_queue (
  id bigserial,
  method text not null,
  url text not null,
  headers jsonb,
  body bytea,
  timeout_milliseconds integer not null
);
create table net._http_response (
  id bigint, status_code integer, content text, timed_out boolean, error_msg text,
  created timestamptz not null default now()
);
grant all on all tables in schema net to public;
grant usage on all sequences in schema net to public;

create function net.http_post(
  url text,
  body jsonb default '{}'::jsonb,
  params jsonb default '{}'::jsonb,
  headers jsonb default '{"Content-Type": "application/json"}'::jsonb,
  timeout_milliseconds integer default 5000
) returns bigint language sql as $$
  insert into net.http_request_queue (method, url, headers, body, timeout_milliseconds)
  values ('POST', url, headers, convert_to(body::text, 'UTF8'), timeout_milliseconds)
  returning id
$$;

-- --- cron (pg_cron): jobs are listed, never run --------------------------------

create table cron.job (
  jobid bigserial primary key,
  schedule text not null,
  command text not null,
  username text not null default current_user,
  active boolean not null default true,
  jobname text,
  unique (jobname, username)
);
grant select on cron.job to postgres;
-- pg_cron's log of runs. On Supabase postgres only reads it; here the tests
-- also write it, since no job ever runs.
create table cron.job_run_details (
  jobid bigint,
  runid bigserial primary key,
  job_pid integer,
  database text,
  username text,
  command text,
  status text,
  return_message text,
  start_time timestamptz,
  end_time timestamptz
);
grant all on cron.job_run_details to postgres;
grant usage on sequence cron.job_run_details_runid_seq to postgres;
create function cron.schedule(job_name text, schedule text, command text)
returns bigint language sql security definer set search_path = '' as $$
  insert into cron.job (jobname, schedule, command, username)
  values (job_name, schedule, command, session_user)
  on conflict (jobname, username) do update
    set schedule = excluded.schedule, command = excluded.command
  returning jobid
$$;
create function cron.unschedule(job_name text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from cron.job j where j.jobname = job_name and j.username = session_user;
  if not found then
    raise exception 'could not find valid entry for job ''%''', job_name;
  end if;
  return true;
end $$;

-- --- realtime ------------------------------------------------------------------

create table realtime.messages (
  id uuid not null default gen_random_uuid(),
  topic text not null,
  extension text not null,
  payload jsonb,
  event text,
  private boolean default false,
  updated_at timestamp not null default now(),
  inserted_at timestamp not null default now()
);
alter table realtime.messages enable row level security;
alter table realtime.messages owner to supabase_realtime_admin;
grant usage on schema realtime to supabase_realtime_admin;
grant all on realtime.messages to postgres;
grant select, insert, update on realtime.messages to anon, authenticated, service_role;
create function realtime.topic() returns text language sql stable as $$
  select nullif(current_setting('realtime.topic', true), '')
$$;
