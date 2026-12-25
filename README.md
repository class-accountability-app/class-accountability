# Study Pods

> グループ課題を、チームで分けて、最後まで終わらせる。
> Split your group project, share the work, and finish it together.

Study Pods is a progress board for university group projects. A small team from the same class splits its project into tasks, each with one owner, and everyone can see who is doing what and how far it has got. There is no chat, no ranking and no competition, and progress is counted for you wherever possible.

- **Live:** https://www.study-pods.org (installable as a home-screen app)
- **Languages:** Japanese (default) and English
- **Status:** feature-complete for a pilot with one Japanese university class. Before the pilot: sending login emails from study-pods.org (`docs/auth-email/README.md`), then the phone rehearsal and smoke test (`docs/rehearsal.md`, `docs/smoke-test.md`).
- **Origin:** a solo-built university capstone project. Planning and the decision log live in Notion; code and code-level issues live here.

---

## What it does

**For students**
- Log in with a 6-digit code (or a button) sent to your email. Any address works for now; the university-only rule (@andrew.ac.jp) is a switch in the database. The email is in Japanese and English, and the code never shows on a lock screen.
- Join a class with the teacher's code or QR, then start a team, join one with a team code, or ask to join one. Teams are small: up to 6 by default, and the teacher can set 2 to 10.
- A shared project split into tasks. Each task has an owner, a due date and its own measure: done or not, a count (such as slides), or characters written.
- Progress with almost no effort:
  - Connect Google once and the app counts your Doc, Slides or Sheet every 5 minutes. It keeps only the number, never the text.
  - Write inside the app with 「Study Pods で書く」.
  - Log by hand with ＋記録.
- A task turns done the moment it reaches its target, with a short pod animation. If it finishes while the app is closed (a Google count, or an offline entry sent later), you see the animation the next time you open the board.
- Check-ins every few days, meeting polls that show who can make which time, team links, task order, and a timeline.
- Light ways to stay in touch:
  - 声かけ: a one-tap nudge to a teammate
  - 「困っています」 on a task, when you're stuck
  - お休み, when you're taking a break
  - live online status, which you can turn off
- Notifications that are safe on a lock screen: a task is due tomorrow, it's check-in day, a poll has started, the teacher posted.

**For teachers**
- A summary of every team (on track or behind, % done, recent activity) and a read-only view of each team's board.
- Make, move, swap and auto-split teams; set the team size limit; give every team the same class projects; set milestones; post announcements; export a CSV.

**Accessible**
- The public pages and the main logged-in screens pass an axe check (WCAG 2.1 AA) in CI, at phone and desktop width, in Japanese and English. Form fields are at least 16px with visible labels, and nothing moves under reduced motion.

**Privacy, by design**
- Teammates see each other's task numbers, never the text anyone writes or the memos on progress entries.
- The teacher sees the team boards but never your writing, memos, nudges or online status.
- These rules are enforced in the database with Postgres Row Level Security, not only in the app. See [SECURITY.md](./SECURITY.md).
- The privacy policy is at `/privacy`. A first draft of the terms of service (利用規約) is at `/terms`, marked as a draft until it is reviewed.

---

## Stack

| Layer | Choice |
|---|---|
| App | **Next.js 16** (App Router) + **React 19** + **TypeScript**, **Tailwind CSS 4** |
| Language | **next-intl**: Japanese and English, no locale in the URL |
| Data and auth | **Supabase**: Postgres, Auth (6-digit code or magic link; any email for now, university-only behind a switch), **Row Level Security** on every table, Realtime Presence, pg_cron |
| Background work | **Supabase Edge Functions** (Deno): `send-nudge-push` (Web Push) and `sync-google-progress` (Google counting) |
| Editor | **Tiptap 3** (ProseMirror); .docx export in the browser |
| Installed app | PWA: service worker, home-screen icons, offline ＋記録 queue |
| Hosting and CI | **Vercel**; **GitHub Actions** runs lint, typecheck, tests and build on every PR |
| Tests | **Vitest** for the logic; SQL tests in `supabase/tests/` for the database rules |

Node 24 everywhere (`engines` in `package.json`).

---

## Local setup

```bash
git clone https://github.com/class-accountability-app/class-accountability.git
cd class-accountability
npm ci
cp .env.example .env.local   # then fill in your own values
npm run dev                  # http://localhost:3000
```

You need your own Supabase project for a working app. The schema is in `supabase/migrations/` (applied in order). The Edge Functions are in `supabase/functions/` and need their own secrets (see `docs/history.md`, 0018, 0026 and 0058).

> **Never commit `.env.local`.** Real values live in Vercel's environment settings. The app never holds the Supabase service-role key: only the anon key, which is public by design because RLS protects the data.

### Commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run lint` | ESLint |
| `npx tsc --noEmit` | Typecheck |
| `npm test` | Unit tests (Vitest) |
| `npm run build` | Production build |
| `bash scripts/test-rls.sh` | Database privacy tests on a throwaway Postgres (Linux or WSL) |
| `bash scripts/test-e2e.sh` | Browser tests of the logged-in screens with made-up people, on a throwaway database (Linux or WSL) |
| `node scripts/axe-public.mjs [url]` | Accessibility check (WCAG 2.1 AA) of the public pages, at 390 and 1280 px in ja and en, against a running production build |
| `node scripts/make-icons.mjs` | Re-render every app icon from `docs/icons/sp-mark.svg` |

Run lint, typecheck, tests and build before every push; CI runs all four, plus the privacy and browser tests.

---

## Project structure

```
app/                  Next.js App Router: pages, server actions, API routes
components/           UI (board, team, teacher tools, landing, editor parts)
lib/                  Pure rules and helpers, most with *.test.ts beside them
messages/             ja.json and en.json: every user-facing string
i18n/                 Locale detection (cookie, then Accept-Language)
proxy.ts              Request interception (auth checks); Next 16's middleware
public/               Service worker, offline page, icons
supabase/
  migrations/         Schema, RLS policies and functions, in order
  tests/              One SQL file per rule set; each runs and rolls back
  functions/          Edge Functions: push sending and Google counting
e2e/                  Browser tests: made-up people, a throwaway database
scripts/              Test runners, icon rendering, the accessibility check
docs/                 Brand guide, smoke test, rehearsal, demo reset, plans, mockups
```

---

## Documentation

| File | What's in it |
|---|---|
| [CLAUDE.md](./CLAUDE.md) | The rules, who sees what, and how the app works today |
| [docs/history.md](./docs/history.md) | The full technical record: every migration and feature, and why |
| [docs/reference.md](./docs/reference.md) | Details by topic: tests, design, editor, installed app |
| [SECURITY.md](./SECURITY.md) | The security model: RLS, keys, the email switch |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | Branches, PRs and checks |
| [docs/brand.md](./docs/brand.md) | Identity: the pod mark, colours, type, voice |
| [docs/smoke-test.md](./docs/smoke-test.md) | Every feature to try with test accounts, and what to expect |
| [docs/rehearsal.md](./docs/rehearsal.md) | The pre-pilot checklist on real phones |
| [docs/demo-reset.md](./docs/demo-reset.md) | Clearing test data (dry run by default) |
| [docs/auth-email/](./docs/auth-email/) | The two login emails (Japanese and English) and how to set up sending from study-pods.org |
| [docs/plans/](./docs/plans/) | Plans of record for the larger changes |

---

## Workflow

Branch, then commit, then open a PR, let CI pass, then merge. `main` is protected: nobody pushes to it directly. Schema changes go only through `supabase/migrations/`, never through the Supabase dashboard. Each migration that changes a rule adds a test in `supabase/tests/`.

---

## Scope

**In:**
- classes and teams
- group projects with tasks, owners and due dates
- automatic and manual progress, and the in-app editor
- check-ins, meeting polls and notifications
- teacher tools
- the research figures for the capstone: counts only, anonymous, with opt-out

**Deliberately out:** open chat, gamification (points, streaks, leaderboards), matching strangers across universities, and peer report feedback. These were decided, not forgotten; the reasoning is in the Notion decision log.
