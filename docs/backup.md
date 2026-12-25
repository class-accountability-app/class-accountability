# Backing up the database for free

The free Supabase plan keeps **no backups you can download or restore**. Daily
backups start with Pro. Supabase's own advice for free projects is to export the
database regularly with the CLI's `db dump`. This guide does that on the author's
Windows PC (PowerShell), at no cost.

**When:** before every migration applied to the live project (Claude asks first),
and otherwise once a week during a pilot.

**Keep at most 30 days.** The privacy policy promises that a deleted account's
data, "including backups", is gone within 30 days, so a dump older than 30 days
must be deleted (step 4).

## What a dump holds, and where it must never go

The dump holds every account's email and display name, all project data,
check-ins, push subscriptions, the encrypted Google tokens (useless without
`GOOGLE_TOKEN_KEY`, which is not in the dump) and the payment ledger.

Treat it like the database itself:

- **Keep it in a folder outside the repo.** Never put it in git, a chat, an email
  or a synced or shared cloud folder (move it out of OneDrive's Documents if
  that's where it lands).
- **Use a PC whose disk is encrypted.** On Windows that is BitLocker, or "Device
  encryption" in Settings → Privacy & security.
- **Never send it to Claude.** For help with a dump, say what the command
  printed, not what is in the file.

## 1. Once: install the tools

1. **Docker Desktop** (https://www.docker.com/products/docker-desktop/): free for
   personal use and small businesses. The CLI runs `pg_dump` inside a Docker
   container, so Docker must be **running** whenever you make a dump. The
   installer sets up WSL 2 if Windows asks for it.
2. **Node** is already installed (the project needs Node 24), so the CLI runs
   through `npx` with nothing else to install.

## 2. Once: a backup folder linked to the project

In PowerShell, in a new folder that is **not** inside the repo:

```powershell
mkdir C:\study-pods-backups
cd C:\study-pods-backups
npx supabase init          # answer N to the editor questions
npx supabase login         # opens the browser; approve it
npx supabase link --project-ref kivfaatufbhorvvjhjul
```

`link` asks for the **database password**, the one chosen when the project was
made.

- **Where it's kept:** the CLI stores it in Windows Credential Manager, so it
  never sits in a file or in PowerShell's history. Don't type it into a command
  line.
- **If you've forgotten it:** reset it in the dashboard under Project Settings →
  Database. Nothing in Study Pods uses it: the app has only the anon key, and the
  Edge Functions use their own secrets.

## 3. Each time: make a dump

With Docker Desktop running:

```powershell
cd C:\study-pods-backups
$d = Get-Date -Format yyyy-MM-dd
mkdir dumps\$d
npx supabase db dump --linked -f dumps\$d\roles.sql --role-only
npx supabase db dump --linked -f dumps\$d\schema.sql
npx supabase db dump --linked -f dumps\$d\data.sql --use-copy --data-only
```

These are the three files Supabase's "Backup and Restore using the CLI" guide
uses to move a whole project.

**Check that it worked:**

```powershell
Get-ChildItem dumps\$d                                  # three files, none 0 bytes
Select-String -Path dumps\$d\data.sql -Pattern '"auth"."users"' -SimpleMatch -List
```

If the second command prints a line, the login accounts are in the dump. If it
prints nothing, the logins are missing. Then tell Claude what happened (not the
file's contents) before relying on this backup.

## 4. Each time: delete dumps older than 30 days

```powershell
cd C:\study-pods-backups
# Look first: -WhatIf only lists what would go.
Get-ChildItem dumps -Directory | Where-Object { $_.CreationTime -lt (Get-Date).AddDays(-30) } | Remove-Item -Recurse -WhatIf
# Then the same line without -WhatIf.
```

Empty the Recycle Bin afterwards if Windows put them there.

## What the dump does not hold

These are not in the database:

- **Secrets:** Edge Function secrets, Vault entries (`push_webhook_secret`,
  `push_function_url`, `google_sync_function_url`) and Vercel's environment
  variables. They live in Supabase and Vercel and can be set again from their
  sources (`docs/stripe-setup.md`, the 0018 and 0026 entries in `docs/history.md`).
- **Auth settings and email templates:** the templates' source is
  `docs/auth-email/`.
- **The Edge Functions:** their code is in `supabase/functions/`.
- **Scheduled jobs:** the pg_cron jobs are created by the migrations.
- **Stored files:** Study Pods uses no Supabase Storage.

## Restoring

Don't restore over the live project alone.

1. **Practise on a spare project first.** Restore into a new free project (the
   free plan allows two), following Supabase's guide "Backup and Restore using
   the CLI" with `psql`, and check that the data is there.
2. **Restoring the live project:** decide this together with Claude, because the
   existing data has to go first.
