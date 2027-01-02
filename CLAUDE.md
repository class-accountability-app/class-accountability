# CLAUDE.md

The rules for working in this repo, and how the app works today. Read this before doing anything.

- **`docs/history.md`**: why each change was made and how it works, one entry per migration or feature. Before you change something, read its entry (`grep -n "^## " docs/history.md`, or grep the table, function or component).
- **`docs/reference.md`**: details by topic (tests, design, editor, installed app, Google counting, pushes, page transitions).
- **`docs/brand.md`**: the identity. **`docs/plans/`**: the plans of record.

A later history entry wins over an earlier one, and the code wins over both. **Each PR adds its own history entry. Change this file only when a rule or something said here changes, and keep it short.**

## What this project is

Study Pods (https://www.study-pods.org): a group-project app for university students in Japan. A class forms small teams ("pods" in the code, `pairings` in the database), and everyone in a team passively sees each other's progress. Mutual accountability, without chat. Solo-built capstone project; Japanese first, English too, often used on a phone.

The loop: sign up → join a class → start or join a team → the team's project (tasks with owners) → progress is logged, by hand or automatically → teammates see it live → every few days (default 4) each member shares a check-in → optional 声かけ (nudge).

- **Projects:** a team can run several at once, its own or ones the teacher gave every team. Finished ones stay as read-only history. The board (`/classes/[classId]/project`) is the main screen.
- **A task is measured** by status, by a count (slides, rows, words) or by characters. Numbers come from ＋記録, from the in-app editor, or from a linked Google file that the server re-counts about every 5 minutes in the daytime. A counted task turns 進行中 by itself when its count grows, and done when it reaches its goal.
- **Teams** are formed by the students or by the teacher. The size limit is per class, 2–10, default 6.
- **An account is a student or a teacher, for good** (0072): chosen at sign-up, or a student by joining a class. Only the owner's SQL changes it; `accountType()` reads it.
- **Teachers** ("organizers") sign themselves up. They manage classes and teams and get a read-only view of each team's board. They are never counted as students and never in a team.
- **Paying:** students never pay. Each teacher gets one free class per semester; more cost ¥3,000 per class and semester. A class without a plan takes no new students, but nobody loses anything.
- **Login** is a 6-digit code or a button by email. Never assume one mail app.

**Not live yet:** the bot check on the login page (`docs/auth-email/README.md`, section 6); card payments (`stripe-webhook` is deployed, but there are no keys; test keys go on Vercel's Preview only; `docs/stripe-setup.md`). `/legal` names the seller (`SELLER_NAME` in `lib/legal.ts`); without it a live key shows no card button.

## Stack

- **Next.js 16** (App Router) + **TypeScript** + **Tailwind**; **Vercel**; CI on **GitHub Actions**
- **Supabase**: Postgres + Auth (email code) + **Row Level Security** + Realtime Presence + pg_cron + Edge Functions
- **next-intl**, Japanese and English, no locale in the URL: the `locale` cookie, then `Accept-Language` (ja → Japanese, anything else → English), then Japanese (`i18n/`)
- Node 24 everywhere (`engines`); Node 20's npm rejects the lock file. The author's machine is Windows (PowerShell).
- The root request-interception file is **`proxy.ts`** (Next 16), not `middleware.ts`. Don't recreate `middleware.ts` at the root.

## Commands

- `npm run dev` / `npm run build` · `npm run lint` · `npx tsc --noEmit` · `npm test` (Vitest)
- `bash scripts/test-rls.sh [name ...]`: the RLS tests on a throwaway local Postgres (16+; Linux or WSL)
- `bash scripts/test-e2e.sh [Playwright options]`: the browser tests of the logged-in screens (Linux or WSL)
- `bash scripts/check-migration-safety.sh`: search_path and policy style in new migrations
- `node scripts/axe-public.mjs [baseUrl]`: accessibility of the public pages, against a running production build (a full `test-e2e.sh` runs it too)
- Run lint + typecheck + test + build before every push. CI runs all of these.
- By hand: `docs/smoke-test.md` (every feature), `docs/backup.md` (before each live migration), `docs/demo-reset.md`.

### RLS tests

`supabase/tests/rls_*.sql` check what the database allows each kind of user. Each file is ONE transaction that ends in `ROLLBACK`: it makes throwaway `rls-test-*@andrew.ac.jp` users, impersonates them (`set local role authenticated` + `request.jwt.claims`), raises `FAIL: …` on the first broken rule, and ends with the row `all RLS tests passed`.

- A migration that changes a policy, trigger, function or grant updates its test in the same PR. One that removes a table repairs the tests that used it. New files are picked up by name.
- CI replays every migration on an empty Postgres 17 with stand-ins for Supabase's own parts (`supabase/tests/ci/stubs.sql`; never run it on the live project). A migration that uses something new from Supabase needs a stand-in there.
- **Live migrations:** write `dry<NN>.sql` (the migration + its tests, one transaction, ends in `ROLLBACK`, no top-level `DELETE`: Supabase's approval prompt times out on one). Ask before running anything on the live project. Count `auth.users`, `profiles` and `nudges` before and after, and compare. Then apply, compare the live function with the repo, and only then merge, unless the app hides the feature until the migration is there.

### Browser tests

`e2e/*.spec.ts` (Playwright) click through a production build as made-up people, on a phone in Japanese and on a computer in English, with the real database rules on a throwaway database.

- A change to a tested flow updates its test in the same PR. Find things by the app's own words, `t('project.log.open')` (`e2e/helpers.ts`). A test makes its own class and people.
- **Accessibility** (axe, WCAG 2.1 AA): a new screen gets an `expectAccessible(page, name)` in `e2e/accessibility.spec.ts`. Never switch a rule off to pass.
- No retries and no skipping: a test that passes only sometimes is a bug to find. Any page crash or 5xx fails the test.
- Never point them at the live project. Not covered: real emails, Realtime, Edge Functions, Google, Stripe, Safari (that is `docs/smoke-test.md`).

## Non-negotiable rules

1. **Every Postgres table has RLS enabled**, in the same file that creates it. A table without it is publicly readable with the anon key, which ships to the browser. CI fails the PR otherwise.
2. **The `service_role` key is server-side only.** Never in client code, never in a `NEXT_PUBLIC_` var, never committed. In fact the Next.js server doesn't have it either: only Edge Functions do. The anon key is public by design.
3. **Authorization lives in the database, not the app.** Who sees what (table below) is enforced by RLS policies and `security definer` functions that check the caller; frontend checks are UX. Policies are `to authenticated` only and use helpers such as `is_project_member`, `is_task_owner`, `is_class_student` and `is_class_organizer`. For anything about studying in a class use `is_class_student`, not `is_class_member` (teachers are members too).
4. **Who may sign up is decided in a DB trigger**, not the login form. `private.signup_settings.university_only` is the switch: off since 2026-12-17 ("for now"), so any address may sign up; on, only andrew.ac.jp. Only the project owner flips it, by SQL. Addresses in `private.allowed_test_emails` are test accounts, left out of research; never write one in the repo.
5. **Schema changes go in `supabase/migrations/*.sql`** (that spelling), never through the dashboard. Every new function sets `search_path` in its header (before `as $$`), and policies call `(select auth.uid())`, never a bare `auth.uid()`. CI checks both (from 0057 on).
6. **`main` is protected.** Work on a branch, open a PR, let CI pass, merge. Never commit to `main` directly.
7. **Never use `getSession()` in `proxy.ts` for auth decisions; use `getUser()`**, which revalidates the token.
8. **No hard-coded UI strings.** Every string lives in `messages/ja.json` and `messages/en.json`; add each key to both (`npm test` fails if they drift). Japanese is the default, polite です・ます. Server actions return an error key from `lib/errors.ts`, never a raw database message; unexpected errors go through `toErrorKey()` / `logServerError()`, which log code and message but no user data. Login is the exception: `signInWithOtp` stays in the browser so Supabase's per-IP limits apply per student (a class on one Wi-Fi still shares one: `docs/auth-email/README.md`, section 5), and maps errors with `loginErrorKeyFor()`.
9. **Dates only through `lib/date.ts`, in Asia/Tokyo.** Never call `toLocaleString()` / `toLocaleDateString()` or build "N days ago" by hand. Days are Tokyo calendar days; weeks start on Monday 00:00 JST (`tokyoWeekStart()`).
10. **Form fields are at least 16px with a visible label.** A placeholder is an example, never the label. Use the right keyboard (`inputMode="numeric"` for whole numbers, `"decimal"` for hours, `type="email"` + `autoComplete="email"`). Errors sit under the field, linked with `aria-describedby` (`components/form-errors.tsx`).
11. **Design language: soft pastel.** Colours are the tokens in `app/globals.css`; never hard-code a new hex.
    - Each tint means one thing: Penna = your own work, Hudson = needs attention, Country Rubble = from the teacher, Farmer's Market = done / on track. On teammates' online cards a tint only tells people apart. The vivid green means only "online, here right now" (and the logo's last pea).
    - Never use a colour as the only signal: say it in words too.
    - Pill buttons from `components/buttons.ts`, one filled button per screen area; white 20px cards (`.rule-card`); light theme only; no downloaded Japanese font (it broke CI builds); nothing moves under reduced motion.
    - More: `docs/reference.md` (Design), `docs/brand.md`. The mockups are the source for copy and layout, not for colours.

## Who sees what

| | Teammates | The class's teacher | Classmates |
|---|---|---|---|
| Display name | yes | yes, with their team | yes |
| Tasks, owners, live totals, status, links | yes | yes, read-only | no |
| Check-ins with their notes | yes | yes, from 2026-11-14 on | no |
| Day a task was finished; whether it uses a Google file or the editor | yes | yes, not the file itself | no |
| Memo on a progress entry | no (only the logger and the task's current owner) | no | no |
| **Text written in Study Pods** | **never**: only its writer, only the count is shared | **never** | **never** |
| 「困っています」 note, お休み, online status, last day opened | yes | no | no |
| Poll answers and meeting notes | yes | no (title and time of fixed meetings only) | no |
| 声かけ | only sender and recipient | no | no |
| Email address | no | no | no |

- Only counts are ever read from Google, never text or cell values. Research uses counts only, never text, with groups under 5 hidden (`private.research_*`; **after any change to the excluded list, delete earlier exports and export again**). Never print anything about a real account beyond those outputs.
- **When this table or the price changes, change these together:** the privacy policy and its date, the terms, `/pricing`, `project.teacherSees`, `teacher.privacy`, the landing FAQ, `forTeachers`, the teachers' PDF (`docs/teacher-one-pager/`, then `node scripts/make-teacher-pdf.mjs`), `my_data()` and this table. If the pilot has a consent form, tell the author to check it.

## Data model

Tables in `public`, by topic. `private` holds secrets, switches and records with no client access.

- **People and classes:** `profiles`, `classes`, `class_memberships` (`role` student or organizer), `class_plans`, `class_projects`, `class_announcements`, `class_milestones`
- **Teams:** `pairings` (a team), `pairing_members` (one team per class), `pod_invitations`, `pod_join_codes`, `nudges`, `member_presence`
- **Projects:** `projects` (`status` active or done), `project_tasks`, `task_progress`, `project_checkins`, `task_dependencies`, `project_links`, `task_sources` (Google links)
- **Meetings:** `meeting_polls`, `meeting_poll_options`, `meeting_poll_votes`, `meeting_notes`
- **Writing:** `task_documents`, `task_document_versions`
- **Per person:** `push_subscriptions`, `calendar_feeds`; queues `push_events`, `push_held_nudges`; `private.daily_use` (today's counts)

What to keep true:

- **Two ways to write.** Projects, tasks, manual entries, task order, team links, meeting notes, poll answers, nudges and invitations are written directly, under RLS and triggers. Everything else (joining, teams, class settings, check-ins, polls, writing, Google links, presence) goes only through checked functions. Add a function rather than widening a policy.
- **A text belongs to its writer.** When someone else takes the task it becomes an ordinary one and keeps its count (0075).
- **The last student to leave a team takes its project along**: anything that moves or removes a student asks first and says so.
- **Totals are summed from `task_progress` on read**, never stored. The server's clock stamps entries; `client_id` makes a repeated save harmless. Whatever tells or adds something for others brings such an id too (`useRequestId()`, `lib/sent-once.ts`, 0078). Only `record_synced_count()` (service_role) writes Google numbers.
- **Daily limits** (0070, 0077, `SP025`): 5 polls, 10 changed meeting times and 200 ＋記録 entries per person, 10 announcements per class, 10 new classes per teacher. A project has at most 100 tasks (`SP026`), a team 20 projects of its own at once (0071, `SP027`; the teacher's are extra).
- **Never both types** (0072, a CHECK on `profiles`): a teacher can't join a class as a student (`SP028`), a student can't become a teacher (`SP029`). A teacher from before 0072 may still study in a class: keep that working.
- **Check-in rounds are counted from `projects.checkin_from`**, never from `start_date`: a new rhythm moves it, so that the round going on stays (0078).
- **Days are 2020–2099** (`DAY_RANGE`, `isDay()` in `lib/date.ts`, and a CHECK on each column): a mistyped year once broke the board for a whole team.
- **A finished project is read-only** (`SP016`) until a member reopens it (`reopen_project()`, 0075), a closed class takes no new students (`SP023`), and a class without a plan takes none either (`SP021`).
- **Queries for "my team's project" filter `status = 'active'`** and expect several; `loadMyPodProject()` picks the one shown (`lib/current-project.ts`). A page about one project (a meeting) links to the others with `ProjectLink`, which switches first; a link from outside the app (a push, the calendar) goes through `/project/open/[projectId]`.
- **Deleting an account** (`delete_my_account()`, and by itself a year after the app was last opened: 0077) cascades from `profiles`. A new column that points at a person needs a cascade or `set null` on purpose, and must be added to `my_data()` or listed as left out (`rls_my_data.sql` fails otherwise). An auth table without a foreign key (like `auth.flow_state`) needs its own delete in `private.delete_account()`.
- **Custom error codes are `SP001`…**, each with its meaning in `lib/errors.ts`. A new one gets the next number, a line there and a message in both languages.
- In SQL functions a bare `code` can mean the column: qualify parameters (`pod_by_join_code.code`).

### Edge Functions and pushes

`supabase/functions/`: `send-nudge-push` (every push), `sync-google-progress` (Google counting) and `stripe-webhook` (card payments). All deploy with `verify_jwt = false`; their HMAC signature is the login.

- **Never put a secret in a pg_net request**: its queue is readable. Requests carry a signature made from Vault's `push_webhook_secret`.
- **Deploy the function before the migration** that sends it something new.
- The 9:00 reminders go out as one push per person (0077): a new one joins `private.queue_morning_reminders()` and `_shared/morning.ts`.
- Lock-screen words never name a poll, a team, or a login code (the login email's subject does carry the code, so phones can offer it: `docs/auth-email/README.md`, section 2). Quiet hours are 23:00–07:00 JST. A push opens only paths that match `PUSH_PATH` (`_shared/push-path.ts` and `public/sw.js`, kept equal by a test).
- `_shared/` holds copies of the app's push words and character count; tests keep them equal.
- Google scope is `drive.file` only. Refresh tokens are stored encrypted with `GOOGLE_TOKEN_KEY`. Secrets go straight into Vercel or Supabase, never into chat or the repo. Names of all settings: `.env.example` and `docs/history.md` (0018, 0026, 0058).

## Patterns that are easy to break

- **A page reads through `createPageClient()`**, actions and routes through `createClient()`: when Supabase doesn't answer, a page must say so, never "logged out" or "nothing here" (0077).
- **Supabase queries run only when awaited.** `void supabase.rpc(…)` sends nothing (a test refuses it).
- **Call a server action through `trySend()`** (`lib/try-send.ts`), or a lost connection replaces the page and what was typed is gone. A test fails without it.
- **A login that ended under an open page** is answered with a pop-up on that page (`components/login-again.tsx`), never with a link to `/login`: that clears drafts and queued entries. Show an error key with `FormError`, `FieldError` or `ErrorText`, which bring its button.
- **Rules live in pure, tested functions in `lib/`**; pages and actions call them.
- **Documents:** never render one as HTML (`components/doc-view.tsx`; no `dangerouslySetInnerHTML`); the server recounts and re-checks every save (`lib/doc-schema.ts`); saving never calls `revalidatePath` (leaving the editor refreshes instead). All `@tiptap/*` packages stay on one exact version.
- **A button that is replaced by a form or a question** keeps the keyboard's place with `useStepFocus` (`components/use-step-focus.ts`).
- **Service worker** (`public/sw.js`): caches only build files, icons and the offline page, never a page or data. Bump `VERSION` when those change. `manifest.webmanifest`, `sw.js` and `offline.html` must never redirect to /login.
- **On the device:** unsaved writing, offline ＋記録 and notices sit in IndexedDB or localStorage. Sign-out, `/login` and account deletion clear drafts and queued entries; anything new that holds a student's data must be cleared there too.
- **iPhone:** installed apps have their own cookies (so the code, not the email's button), ask for notification permission straight from a tap, and the keyboard covers fixed dialogs (`lib/keyboard-sheet.ts`).
- **Page changes:** a new folder with several pages needs its own `template.tsx`. No `<ViewTransition>`: iPhone Safari drew two pages over each other.
- **Kept pages:** the tabs' pages load before they are tapped. So every save calls `revalidatePath()` (or `router.refresh()` in the browser), or people see their old data, and a tab's page only reads while it renders.
- **Pop-ups:** every `<dialog>` is a `.pop-up` or `.quick-sheet`, opened and closed with `openDialog()` / `closeDialog()` (`lib/dialog.ts`), never `close()` directly: that skips the closing animation.
- **Every page has a title:** `export const generateMetadata = () => pageTitle('…')` (`lib/page-title.ts`), the name in `pageTitles` in both languages. A test fails without it.
- **The browser gets only the message groups it writes** (`lib/client-messages.ts`); a test says when one is missing.
- **Public pages** are listed in `lib/public-paths.ts`, the sitemap, robots and `scripts/axe-public.mjs`: add a new one to all four.
- **Icons** come from `docs/icons/sp-mark.svg` through `scripts/make-icons.mjs`; the link previews from `docs/og-image/` (`/` and `/teachers`), changed together with the title of their page.
- **The public demo for teachers** (`/teachers/demo`) draws the app's own screens (`components/teacher/*-view.tsx`) with an invented class (`lib/demo-class.ts`). A teacher's tool takes its actions from `useTeacherActions()`, never from a server action directly, or the demo would send something. When a teacher's SQL function changes, change its twin there.

## Scope discipline

**Cut. Do NOT build these without being asked:** open chat, gamification (points, rankings, streaks), peer report feedback, matching strangers across universities, email digests, reusing a class next semester. These are the author's decisions, not gaps.

Never merge the `spike/google-docs-poc` branch; it is only a reference.

## Working style

- This is a learning project the author must be able to defend. Explain what you're doing and why; don't just emit code.
- Ask before writing files or running commands that change things. Show a plan first for anything touching more than ~2 files.
- Never capture, read or move a user's session cookie or token, not even a test account's and not even into a temp file. For Lighthouse (or any tool) on a logged-in page, ask the author to run it in Chrome DevTools.
- Keep UI minimal and in the existing style. Don't redesign what wasn't asked about.
- Decisions of record live in Notion, not here. If a real architectural choice comes up, flag it so the author can log it.
- Skills: use find-skills to look for one that fits the task. Before installing one, show its name, publisher, source repo and install count, and wait for an OK. Install with -g, never into the repo, never with -y. Prefer official publishers (anthropics, vercel-labs, supabase).
