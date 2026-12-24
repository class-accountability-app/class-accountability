# Sourced by scripts/test-rls.sh and scripts/test-e2e.sh: a throwaway Postgres
# prepared like Supabase's (supabase/tests/ci/stubs.sql) with every migration
# applied. Never touches the live project: only a server on this machine is
# accepted. The caller sets `work` (its own temp folder) and `db`.
#
# With PGHOST set (CI) it uses that server, whose superuser must be
# supabase_admin. Without it, it starts its own from the installed Postgres;
# stop_server in the caller's cleanup stops it.

own_server=""
as_postgres=()

stop_server() {
  if [ -n "$own_server" ]; then
    "${as_postgres[@]}" "$pg_bin/pg_ctl" -D "$work/data" -m immediate stop >/dev/null 2>&1 || true
  fi
}

start_server() {
  if [ -z "${PGHOST:-}" ]; then
    pg_bin=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1 || true)
    [ -n "$pg_bin" ] || pg_bin=$(dirname "$(command -v initdb || true)" 2>/dev/null || true)
    if [ ! -x "$pg_bin/initdb" ]; then
      echo "No local Postgres found. Install postgresql, or set PGHOST to a local one." >&2
      exit 2
    fi
    # Postgres refuses to run as root.
    if [ "$(id -u)" = 0 ]; then
      chown postgres "$work"
      as_postgres=(setpriv --reuid=postgres --regid=postgres --clear-groups)
    fi
    "${as_postgres[@]}" "$pg_bin/initdb" -D "$work/data" -U supabase_admin -A trust -E UTF8 --locale=C.UTF-8 >/dev/null
    own_server=1
    "${as_postgres[@]}" "$pg_bin/pg_ctl" -D "$work/data" -l "$work/log" -w start \
      -o "-k $work -c listen_addresses='' -c fsync=off" >/dev/null
    export PGHOST="$work" PGPORT=5432
  fi

  case "$PGHOST" in
    localhost | 127.0.0.1 | ::1 | /*) ;;
    *) echo "Refusing: PGHOST ($PGHOST) is not this machine." >&2; exit 2 ;;
  esac
  unset PGHOSTADDR PGSERVICE PGDATABASE PGUSER PGOPTIONS
}

# Shown on the pull request's Files tab; plain runs don't need it.
annotate() {
  if [ -n "${GITHUB_ACTIONS:-}" ]; then echo "::error file=$1::$2"; fi
}

admin() { psql -X -q -v ON_ERROR_STOP=1 -U supabase_admin "$@"; }
owner() { psql -X -q -v ON_ERROR_STOP=1 -U postgres -d "$db" "$@"; }

# An empty database, prepared like Supabase's, then every migration in order.
make_database() {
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

  local count=0 f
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
}
