# Plan: alerts when something breaks

> Agreed with the author on 2026-12-25. Part 1 is built (`docs/history.md`, "Health check and alerts, part 1"). Part 2 is 0068 (`docs/history.md`).

## Why

Before this, these failed without telling anyone:

- **Google counting:** `sync-google-progress` answers 204 even when every file read failed.
- **Pushes:** `send-nudge-push` marks a row sent before sending it, so a failure is only a line in the function's log.
- **Scheduled jobs:** if pg_cron stops, or a Vault secret is missing, the calls simply don't happen.

## Part 1: is the site up? (done)

`/api/health`, a GitHub workflow twice an hour, one public issue assigned to the author.

## Part 2: are the background jobs working? (0068)

Built as below, with two changes: a job whose latest run failed also counts, so a daily job isn't missed; and pushes are counted per hour, not per day, so "the last 24 hours" is exact.

Migration 0068 adds `public.system_health()`, callable without a login, that returns only names with ok or failing. `/api/health` reports them, and `CHECKS` in `scripts/check-health.mjs` gets their words.

| Check | Failing when |
|---|---|
| Scheduled jobs | the 15-minute job hasn't succeeded for 45 minutes, or a needed Vault secret is missing |
| Functions | the latest answers in `net._http_response` (kept about 6 hours) are mostly errors or timeouts |
| Google counting | in the daytime, no working link was counted for 90 minutes, or most links lost access at once |
| Pushes | most sends in the last 24 hours failed: a new private table with daily totals, written by the push function |

- Counting stops from 00:00 to 07:00 JST, and a file unchanged for a day is read only every 30 minutes: the 90 minutes start after 07:00.
- Few links or few pushes must not raise an alert (one student deleting one file is not an outage).
- The push function must keep working before 0068 is there.
- An alert that is already open should say so when a different check starts failing.
- Order: tests in CI, a backup, `dry68.sql` on the live project (ask), apply (ask), then merge.

## Not covered

Login emails (only sending one would show it), and slow pages.
