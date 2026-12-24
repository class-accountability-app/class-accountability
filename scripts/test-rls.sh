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
. scripts/lib/throwaway-db.sh

cleanup() {
  stop_server
  rm -rf "$work"
}
trap cleanup EXIT

start_server
make_database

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
