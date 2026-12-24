#!/usr/bin/env bash
# Checks the migrations from FIRST (default 0057) on for two mistakes that
# Supabase's advisor flags and 0060 fixed in the older files:
#   1. a function without `set search_path` (written before `as $$`, the
#      repo's style);
#   2. a policy that calls auth.uid() per row instead of (select auth.uid()).
# Older migrations are skipped: 0060 fixed what they left behind.
# Usage: scripts/check-migration-safety.sh [FIRST]   (run by CI)
set -euo pipefail

first="${1:-0057}"
fail=0

for f in supabase/migrations/*.sql; do
  [ -e "$f" ] || continue
  num=$(basename "$f" | grep -oE '^[0-9]+' || true)
  [ -n "$num" ] || continue
  [ "$((10#$num))" -ge "$((10#$first))" ] || continue

  # Comments out, lowercase.
  code=$(sed 's/--.*$//' "$f" | tr '[:upper:]' '[:lower:]')

  # 1. Each `create [or replace] function` header (up to `as $`) names a search_path.
  missing=$(printf '%s\n' "$code" | awk '
    /create (or replace )?function/ { inhead = 1; has = 0; name = $0 }
    inhead && /search_path/ { has = 1 }
    inhead && /(^|[[:space:]])as[[:space:]]+\$/ {
      if (!has) { gsub(/^[[:space:]]+/, "", name); print name }
      inhead = 0
    }')
  if [ -n "$missing" ]; then
    while IFS= read -r line; do
      echo "::error file=$f::Function without set search_path: $line"
    done <<< "$missing"
    fail=1
  fi

  # 2. Policies: every auth.uid() sits inside (select auth.uid()).
  stmts=$(printf '%s\n' "$code" | tr '\n' ' ' | tr ';' '\n' | grep -E '(create|alter) policy' || true)
  if [ -n "$stmts" ]; then
    while IFS= read -r stmt; do
      stripped=$(printf '%s' "$stmt" | sed -E 's/\([[:space:]]*select[[:space:]]+auth\.uid\(\)[[:space:]]*\)//g')
      if printf '%s' "$stripped" | grep -q 'auth\.uid()'; then
        name=$(printf '%s' "$stmt" | grep -oE 'policy "[^"]*"' | head -n 1)
        echo "::error file=$f::Use (select auth.uid()) in $name, so it runs once per query"
        fail=1
      fi
    done <<< "$stmts"
  fi
done

if [ "$fail" -eq 0 ]; then
  echo "Migrations from $first on: functions set search_path, policies use (select auth.uid())."
fi
exit $fail
