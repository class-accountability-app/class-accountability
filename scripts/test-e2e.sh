#!/usr/bin/env bash
# Browser tests of the logged-in screens, with made-up people on a throwaway
# database: Postgres with every migration, PostgREST, a stand-in for
# Supabase's login (e2e/supabase-stand-in.mjs) and a production build of the
# app, all on 127.0.0.1 and gone afterwards. Never touches the live project.
#
# Usage: scripts/test-e2e.sh [Playwright options]
#   e.g. scripts/test-e2e.sh e2e/writing.spec.ts --project=phone-ja
#   E2E_SKIP_BUILD=1 reuses the last build made by this script (only while
#   writing tests: app changes aren't in it).
#
# Linux only (on Windows: WSL, or let CI run it). Afterwards .next holds a
# build that points at the stand-in: run `npm run build` before `npm start`.
set -euo pipefail
cd "$(dirname "$0")/.."

db=study_pods_e2e
work=$(mktemp -d)
. scripts/lib/throwaway-db.sh

pids=()
cleanup() {
  [ ${#pids[@]} -eq 0 ] || kill "${pids[@]}" 2>/dev/null || true
  wait 2>/dev/null || true
  stop_server
  rm -rf "$work"
}
trap cleanup EXIT

app_port=3222
export STAND_IN_PORT=54399 POSTGREST_PORT=54397 E2E_DB=$db
export E2E_JWT_SECRET=browser-tests-only-not-a-secret-0123456789
export E2E_APP_URL=http://127.0.0.1:$app_port

# Something already answering there would be tested in place of this app.
for port in $app_port $STAND_IN_PORT $POSTGREST_PORT; do
  if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
    echo "Port $port is in use. Stop what is running there first." >&2
    exit 2
  fi
done

# --- PostgREST, a pinned release checked against its hash ------------------------

rest_version=v14.1
rest_sha=bdab6ab3389ca0d6c1f3b8363491674dbca71875c3f30261d92d8fecdde35277
rest_dir=node_modules/.cache/postgrest-$rest_version
if [ ! -x "$rest_dir/postgrest" ]; then
  curl -fsSL --retry 3 -o "$work/postgrest.tar.xz" \
    "https://github.com/PostgREST/postgrest/releases/download/$rest_version/postgrest-$rest_version-linux-static-x86-64.tar.xz"
  echo "$rest_sha  $work/postgrest.tar.xz" | sha256sum -c --quiet
  mkdir -p "$rest_dir"
  tar -xJf "$work/postgrest.tar.xz" -C "$rest_dir" postgrest
fi

# --- The build and the database, at the same time --------------------------------

# Real environment variables win over .env.local, so a developer's own keys
# (and the live project's address) can't end up in this build.
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:$STAND_IN_PORT
export NEXT_PUBLIC_SUPABASE_ANON_KEY=browser-tests-only
# The bot check is on, with a stand-in for Cloudflare's script (e2e/helpers.ts).
export NEXT_PUBLIC_TURNSTILE_SITE_KEY=browser-tests-only
export NEXT_PUBLIC_VAPID_PUBLIC_KEY= NEXT_PUBLIC_FEEDBACK_URL=
export NEXT_PUBLIC_GOOGLE_CLIENT_ID= NEXT_PUBLIC_GOOGLE_API_KEY= NEXT_PUBLIC_GOOGLE_APP_ID=
export GOOGLE_CLIENT_SECRET= GOOGLE_TOKEN_KEY= STRIPE_SECRET_KEY=

build=""
if [ -z "${E2E_SKIP_BUILD:-}" ]; then
  npm run build >"$work/build.log" 2>&1 &
  build=$!
fi

start_server
make_database
# PostgREST logs in as this role and becomes anon or authenticated, as on Supabase.
admin -d "$db" <<SQL
do \$\$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticator') then
    create role authenticator login noinherit;
  end if;
end \$\$;
grant anon, authenticated, service_role to authenticator;
SQL

if [ -n "$build" ] && ! wait "$build"; then
  tail -40 "$work/build.log"
  exit 1
fi

# --- Start everything, then test ----------------------------------------------------

PGRST_DB_URI="host=$PGHOST port=${PGPORT:-5432} user=authenticator dbname=$db" \
PGRST_DB_SCHEMAS=public PGRST_DB_ANON_ROLE=anon PGRST_JWT_SECRET=$E2E_JWT_SECRET \
PGRST_SERVER_HOST=127.0.0.1 PGRST_SERVER_PORT=$POSTGREST_PORT PGRST_LOG_LEVEL=error \
  "$rest_dir/postgrest" >"$work/postgrest.log" 2>&1 &
pids+=($!)
node e2e/supabase-stand-in.mjs >"$work/stand-in.log" 2>&1 &
pids+=($!)
node node_modules/next/dist/bin/next start -H 127.0.0.1 -p $app_port >"$work/app.log" 2>&1 &
pids+=($!)

ready() {
  curl -fsS -o /dev/null --max-time 5 "$E2E_APP_URL/login" 2>/dev/null &&
    curl -fsS -o /dev/null --max-time 5 -X POST "$NEXT_PUBLIC_SUPABASE_URL/rest/v1/rpc/signup_university_only" 2>/dev/null
}
for i in $(seq 1 60); do
  if ready; then break; fi
  if [ "$i" = 60 ]; then
    echo "The app or its database didn't start:"
    tail -20 "$work"/{postgrest,stand-in,app}.log
    exit 1
  fi
  sleep 0.5
done

status=0
npx playwright test "$@" || status=$?
# The public pages' accessibility, on the same build. Only in a full run: with
# options, someone is looking at one test.
if [ $# -eq 0 ]; then
  echo "--- Accessibility of the public pages ---"
  node scripts/axe-public.mjs "$E2E_APP_URL" || status=1
fi
if [ "$status" != 0 ]; then
  echo "--- The app's own log (last lines) ---"
  tail -30 "$work/app.log"
  cat "$work/stand-in.log"
fi
exit "$status"
