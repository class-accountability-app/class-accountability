#!/usr/bin/env bash
# Runs the privacy (RLS) tests on a throwaway Postgres: an empty database, the
# Supabase stand-ins (supabase/tests/ci/stubs.sql), every migration in order,
# then supabase/tests/rls_*.sql. Never touches the live project: only a server
# on this machine is accepted.
#
# Usage: scripts/test-rls.sh [name ...]     e.g. scripts/test-rls.sh rls_team_links
#   With PGHOST set (CI), it uses that server; its superuser must be
#   supabase_admin. Without it, it starts its own server from the installed
#   Postgres and removes it at the end.
#
# A file passes only if psql exits cleanly AND it printed
# "all RLS tests passed" AND it left nothing behind.
set -euo pipefail
cd "$(dirname "$0")/.."

db=study_pods_rls
work=$(mktemp -d)
server=""
as_postgres=()

cleanup() {
  if [ -n "$server" ]; then
    "${as_postgres[@]}" "$bin/pg_ctl" -D "$work/data" -m immediate stop >/dev/null 2>&1 || true
  fi
  rm -rf "$work"
}
trap cleanup EXIT

if [ -z "${PGHOST:-}" ]; then
  bin=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)
  [ -n "$bin" ] || bin=$(dirname "$(command -v initdb || true)" 2>/dev/null || true)
  if [ ! -x "$bin/initdb" ]; then
    echo "No local Postgres found. Install postgresql, or set PGHOST to a local one." >&2
    exit 2
  fi
  # Postgres refuses to run as root.
  if [ "$(id -u)" = 0 ]; then
    chown postgres "$work"
    as_postgres=(setpriv --reuid=postgres --regid=postgres --clear-groups)
  fi
  "${as_postgres[@]}" "$bin/initdb" -D "$work/data" -U supabase_admin -A trust -E UTF8 --locale=C.UTF-8 >/dev/null
  server=1
  "${as_postgres[@]}" "$bin/pg_ctl" -D "$work/data" -l "$work/log" -w start \
    -o "-k $work -c listen_addresses='' -c fsync=off" >/dev/null
  export PGHOST="$work" PGPORT=5432
fi

case "$PGHOST" in
  localhost | 127.0.0.1 | ::1 | /*) ;;
  *) echo "Refusing: PGHOST ($PGHOST) is not this machine." >&2; exit 2 ;;
esac
unset PGHOSTADDR PGSERVICE PGDATABASE PGUSER PGOPTIONS

# Shown on the pull request's Files tab; plain runs don't need it.
annotate() {
  if [ -n "${GITHUB_ACTIONS:-}" ]; then echo "::error file=$1::$2"; fi
}

admin() { psql -X -q -v ON_ERROR_STOP=1 -U supabase_admin "$@"; }
owner() { psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$db" "$@"; }

# --- An empty database, prepared like Supabase's -------------------------------

admin -d template1 <<SQL
do \$\$ begin
  if not exists (select 1 from pg_roles where rolname = 'postgres') then
    create role postgres login createdb createrole bypassrls;
  end if;
end \$\$;
set client_min_messages = warning;
drop database if exists $db;
create database $db owner postgres;
SQL
admin -d "$db" -f supabase/tests/ci/stubs.sql

# --- Every migration, in order ---------------------------------------------------

count=0
for f in supabase/migrations/*.sql; do
  # pg_net and pg_cron aren't in a plain Postgres: the stand-ins replace them.
  if ! sed -E 's/^create extension if not exists pg_(cron|net) .*//' "$f" \
      | owner --single-transaction -f - >/dev/null 2>"$work/err"; then
    echo "FAIL  $(basename "$f") doesn't apply on an empty database:"
    grep -v NOTICE "$work/err" | head -5
    annotate "$f" "This migration doesn't apply on an empty database: $(grep -m1 ERROR "$work/err" || true)"
    exit 1
  fi
  count=$((count + 1))
done
echo "$count migrations applied on Postgres $(owner -At -c 'show server_version')"

# --- The tests ---------------------------------------------------------------------

if [ $# -gt 0 ]; then
  files=(); for n in "$@"; do files+=("supabase/tests/$(basename "$n" .sql).sql"); done
else
  files=(supabase/tests/rls_*.sql)
fi

leftovers() {
  owner -At -c "select (select count(*) from auth.users) + (select count(*) from public.classes)
                     + (select count(*) from net.http_request_queue)"
}

failed=0
for f in "${files[@]}"; do
  name=$(basename "$f" .sql)
  if owner -At -f "$f" >"$work/out" 2>&1 && grep -qx 'all RLS tests passed' "$work/out"; then
    if [ "$(leftovers)" = 0 ]; then
      echo "ok    $name"
      continue
    fi
    why="passed, but left rows behind (it must end in ROLLBACK)"
  else
    why=$(grep -m1 -oE '(ERROR|FATAL|FAIL): .*' "$work/out" || echo "never printed 'all RLS tests passed'")
  fi
  echo "FAIL  $name: $why"
  annotate "$f" "$why"
  failed=$((failed + 1))
done

echo "$((${#files[@]} - failed)) of ${#files[@]} privacy test files passed"
[ "$failed" = 0 ]
