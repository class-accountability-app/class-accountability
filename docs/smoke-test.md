# Smoke test (before the pilot)

A walk through every feature, end to end, on the live site. Most of what
shipped between 2026-10-30 and 2026-11-02 is covered by unit tests and the
RLS tests in `supabase/tests/`, and the main steps by the browser tests in
`e2e/` (made-up people, a made-up database), but not by anyone tapping
through it on a real phone against the live project. This script is for the
author: the assistant never signs in as anyone (CLAUDE.md, Working style).

**You need**
- The organizer account (`O`).
- Three student test accounts, `A`, `B`, `C`: addresses in
  `private.allowed_test_emails` (never written in the repo). Test accounts are
  left out of research automatically.
- Two devices or browser profiles (one per person at a time). A phone for the
  push and offline steps; iPhone needs the app added to the home screen.
- A Google account for `A` with one Doc, one Slides file and one Sheet you can
  pick (any content; a Google Form's responses sheet is ideal).

Tick each box. Anything that doesn't match the **Expect** line: note the step
number, the account and a screenshot, and send it to me.

When you're done, reset with `docs/demo-reset.md` if you want a clean demo.

---

## 1. Login and first run

- [ ] 1.1 `A` opens the site, enters the email, gets the code mail. **Expect:**
  6-digit code and a button; the code screen links to Gmail and Outlook.
- [ ] 1.1b (0056) Sign up with a personal address (not @andrew.ac.jp) that
  has never logged in. **Expect:** while sign-up is open, the login screen's
  hint says any address works, the code mail arrives and the account works
  like any other. Then, as the project owner, `update private.signup_settings
  set university_only = true;` and try another new personal address.
  **Expect:** the hint says only @andrew.ac.jp, and sending the code shows
  「@andrew.ac.jp のメールアドレスだけ使えます…」. Set it back to `false`
  afterwards if sign-up should stay open.
- [ ] 1.1d (2026-12-30, once the bot check is on: `docs/auth-email/README.md`,
  section 6) Log in on a computer, on a phone and in the installed iPhone app,
  and send the code again after a minute. **Expect:** all of them work, mostly
  without anything to tap. With `https://challenges.cloudflare.com` blocked
  (DevTools → Network → block), sending the code says
  「ロボットではないことを確かめられませんでした…」.
- [ ] 1.1c (2026-12-17) Logged out, open the login page's 「利用規約」 link.
  **Expect:** `/terms` opens without a login, says 「施行日：2027年1月1日」 (no draft
  notice), section 12 names the court of the operator's address, and its
  footer links to the privacy policy, the terms, pricing and /legal. The login
  page says 「続けると、利用規約とプライバシーポリシーに同意したことになります」. After
  logging in, Home shows 「利用規約ができました」 once (until 2027-03-31);
  「わかりました」 hides it on that device. Switch to English: the
  whole page changes.
- [ ] 1.1d (2026-12-25) On a phone, logged out, type your own address with
  `gmaill.com` (two l's) and send. **Expect:** 「…@gmail.com ではありませんか？」
  and no mail yet; 「はい、直して送る」 sends the code to the right address.
- [ ] 1.1e (2026-12-31) On an iPhone (iOS 26 or later, notifications on for the
  mail app): ask for a code, stay on the page and tap the code field.
  **Expect:** the mail's subject has the code; the keyboard offers it when the
  notification comes, and one tap on it logs in. Copying the code and holding
  the field to paste works too.
- [ ] 1.2 `A` enters the code. **Expect:** 「Study Pods をどう使いますか？」;
  choosing 学生 shows 「表示名を決めましょう」 and that it can't be changed to a
  teacher later; saving a name goes to Home. 設定 says 「アカウントの種類：学生」,
  and nothing on Home, クラス or 設定 offers to register as a teacher.
- [ ] 1.2b A new account that opens a class link (or a team link) first.
  **Expect:** no question: straight to the name, with 「学生ではなく、先生として
  使う方はこちら」 under the button.
- [ ] 1.2c (needs 0072) A new account that chooses 先生. **Expect:** what a
  teacher account does, with the name; 「先生として登録して、クラスを作る」 opens the
  create-class form. The third tab is お知らせ, ＋ creates a class (no 「コードで
  クラスに参加」), and Home says 「最初のクラスを作りましょう」 until the first class
  exists. Opening another class's student link says 「これは学生のためのリンクです」.
  設定 has no オンライン表示, お休み, Google or calendar, and 「通知を受け取る」 says
  it is about a team that has been quiet for a week.
- [ ] 1.2d (2026-12-31) Logged out, open `/`, then 「先生の方へ」 in the footer.
  **Expect:** a page for students and a separate one for teachers
  (`/teachers`), each with its own picture, questions and start button. There
  the footer says 「学生の方へ」 and leads back.
  「デモを試す」 opens a teacher's class page without logging in, with
  「デモ（架空のデータ）」 at the top: write an announcement, move a student, open a
  team's board and its report. Reload: everything is as it was. With a new
  account, 「学生としてはじめる」 goes login → the student's name step and 「先生と
  してはじめる」 login → the teacher's, both without the student/teacher question.
  With an account that exists, both end inside the app.
- [ ] 1.2e (0062) As a student in a team with a due date on an own task: 設定 →
  「カレンダーに予定を表示」 → 「カレンダー用のURLをつくる」, copy it, and add it in
  Google Calendar on a computer (and with 「カレンダーアプリで開く」 on an iPhone).
  **Expect:** a 「Study Pods」 calendar with my own due dates, confirmed meetings
  and check-in days, nothing of a teammate's. After reloading 設定 the URL is
  gone and the card says when a calendar last read it. 「オフにする」, then open
  the copied URL in a private window: a 404.
- [ ] 1.3 Settings → language switch to English and back. **Expect:** the
  whole UI changes, no untranslated keys (`project.xyz`-style text).
- [ ] 1.3b (2026-12-31) On an iPhone, in Safari and in the installed app: 設定 →
  ログアウト. **Expect:** the login page, not 「アドレスが無効です」.
- [ ] 1.3c (2027-01-01) `A` opens the board in two tabs, types a check-in in the
  first and signs out in the second, then presses 仲間に共有する in the first.
  **Expect:** 「ログインが切れました」 with 「ログインする」, which opens a pop-up; the
  code from the email logs in, the note is still there, and sharing works. The
  same again, with the email's button instead of the code: coming back to the
  first tab closes the pop-up. Once more on an iPhone, in the installed app,
  with the code: the keyboard doesn't cover the field or the button.
- [ ] 1.4 (2026-11-15) A brand-new student joins their first class with the
  code. **Expect:** 「チームに入りましょう」 (step 2 of 3) with three cards, each
  with a line of explanation: 「新しいチームを作る」 (→ the project page),
  「仲間のチームに入る」 (a team code → the team's join page), 「クラスのチーム
  から選ぶ」 (→ the class page's list of teams); under them 「あとで決める」 with
  a line about classes where the teacher makes the teams (→ the class page).

## 2. Organizer: class, teams, names, swap (0036, 0039)

- [ ] 2.1 `O` opens the class page. **Expect:** join link + QR, student count,
  チームの管理, お知らせ, 目安, the class project list (add, edit, remove; several at once), the team summary.
  The filled button at the top is 「学生を招くリンクとQRへ」 while the class has no
  student, and 「お知らせを書く」 after that.
- [ ] 2.1b (0045) `O` opens 「＋ プロジェクトを追加」, adds a second project with
  two tasks. **Expect:** it appears in the list; every existing team's board
  and Home show a switcher with both projects; the team summary has a line per
  project. 「このプロジェクトをリストから外す」 removes it from the list only:
  teams keep it. Each project row says 「開いて内容を変える」.
- [ ] 2.1c (0046) `O` taps 「このチームのボードを見る」 on a project line of the
  team summary. **Expect:** that team's tasks with owners and numbers,
  check-ins made after 2026-11-14 12:00 JST with their notes, meetings and
  team links; no button or field anywhere; pills to the other teams on the same
  project and to the team's other projects. `A` opening the same URL gets 404.
  `A`'s Home shows 「先生に見えるものが変わりました」 once, until わかりました.
- [ ] 2.1d (0053, team size limit) `O` opens 「チームの人数の上限」 on the class
  page. **Expect:** 6人 selected. Choose 3人, 「上限を保存」. **Expect:**
  「保存しました。」; 自動でチーム分け offers only 2人 and 3人; a student's class page
  says 「最大3人」 and a team of 3 shows 「満員（3人まで）」; a 4th student
  opening that team's code gets 「このチームは満員です（このクラスは1チーム3人まで）」.
  Lower it to 2 with a team of 3: nobody leaves, and the setting says
  「1チームが上限を超えています…」. Put it back to 6 afterwards.
- [ ] 2.2 `A`, `B`, `C` join the class with the code or QR. **Expect:** `O`'s
  student count goes to 3; チームの管理 lists all three without a team.
- [ ] 2.3 `O` ticks `A` and `B`, names the team, 「チームを作る」. **Expect:**
  a team card with A and B; `C` still without a team.
- [ ] 2.4 `O` uses `C`'s 「チームに入れる…」 menu → the A/B team. **Expect:**
  C moves into it (3 members).
- [ ] 2.5 `O` makes a second team: move `C` out (「チームから外す（チームなしに
  戻す）」), then make
  a team of `C` alone. Then on `A`'s menu pick 「…の人と入れ替える」 → `C`.
  **Expect:** A and C have changed teams; both teams keep their size. Each
  time it asks first, and for `C`, alone in the team, it says that the team and
  its project go too (2027-01-02). `A`'s and `C`'s Home says
  「先生がチームを変更しました」, until 「わかりました」.
- [ ] 2.6 Put everyone back as you want them for the rest (A, B, C in one team
  is easiest). **Expect:** the team summary lists each team with its members'
  names, no numbers per person.
- [ ] 2.7 `O` posts an お知らせ. **Expect:** students see it on their board and
  class page; with push on (step 8), a push 「先生からお知らせが届きました」. A web
  address in it opens in a new tab; older ones are under 「前のお知らせ」.
- [ ] 2.x (2026-11-15) As a student, open クラス. **Expect:** each class card
  ends in a worded button (チームのボードへ / 開いてチームを探す); the header
  says 「＋ コードでクラスに参加」. On the class page: one 「チームのボードを開く」
  at the top; in your team card 「クラスメイトをチームに招待」 with 「招待を送る」
  and a line under it, 「このチームを抜ける」 with what happens; 「このクラスに人を
  招く」 says it is the class link, not the team invite. As someone with no
  team, other teams show 「このチームに入れてもらう」 and, once asked, 「お願い済み
  （返事待ち）」. Every member of that team then sees the name with 「チームに入れる」
  and 「断る」 at the top of the board and on Home (2027-01-01).
  (2027-01-02, 0077) The menu in 「クラスメイトをチームに招待」 starts at
  「えらんでください」. After 「招待を送る」 it says who was invited and lists them
  with 「取り消す」; the other person's invitation is gone after that. 「お願い済み」
  has 「取り消す」 too.
- [ ] 2.y (2026-11-15, クラス tab) `A` is in exactly one class and in a team:
  tap the クラス tab. **Expect:** the team's board opens directly, not the
  class page. Under the project's due line, the small button 「クラス・メンバー」
  opens the class page (members, invites, leaving the team); 「チームのボードを
  開く」 there goes back. A student in one class with NO team: the tab opens the class page, as
  before. With two classes: the tab opens the list; a card reading 「チームの
  ボードへ」 opens that class's board, one reading 「開いてチームを探す」 opens
  its class page. `O` (organizer): the tab and cards open the class page.
- [ ] 2.z (2026-11-15, team invite) `A` alone in a team that has a project:
  Home's 次にやること says 「仲間を誘いましょう」 with 「チームのコードとQRを
  開く」. **Expect:** the board opens at チームに招待する (team code, QR, LINE,
  copy). On the class page the same step scrolls to the same card under
  あなたのチーム, which shows while the team has fewer than 6 members and is
  gone in a full team. The class join link stays under 「このクラスに人を招く」.
- [ ] 2.u (2026-12-31) `A` with a task, in a team of two, opens the board on a
  phone. **Expect:** 「あなたのタスク」 with the task on the first screen;
  「チームに招待する」 is one line that opens. On タスクを追加 or チェックイン there
  is only 「← 戻る」, no 「クラス一覧」 above it. A new account sees no 「変わりました」
  notice on Home.
- [ ] 2.v (2026-11-16, live online status; needs 0051 applied and Realtime's
  "Allow public access" OFF) `A` on a phone, `B` on a laptop, both on the
  board. **Expect:** when `B` opens the board, `B`'s card on `A`'s phone turns
  coloured with 「オンライン」 within a couple of seconds; when `B` closes the
  tab or locks the laptop, it goes white about 10 seconds later. `A` switching
  apps for a few seconds and back does not flicker on `B`'s screen. `B` turns
  設定 → 「オンライン表示」 off: `B` goes offline on `A`'s screen at once and
  stays offline while `B` keeps using the app. In DevTools on `C` (another
  team), no websocket message ever mentions `A`'s team.
- [ ] 2.w (2026-11-15, teacher wording) `O` reads the class page. **Expect:**
  the header buttons say 「学生を招くリンクとQRへ」 and 「お知らせを書く」;
  チームの管理 says a menu choice applies at once and that a moved student's
  tasks go back to 担当なし (check on the board after 2.4: C's tasks are
  unassigned, numbers kept); buttons read 「チーム名を保存」, 「○人を自動で
  分ける」, 「お知らせを送る」, 「この目安を消す」; the team summary's link
  reads 「このチームのボードを見る（見るだけ）」.

- [ ] 2.9 (0057) `O` opens the class page. **Expect:** 「このクラスのプラン」 at the top of the tools,
  olive: a class made before 0057 says it is free until 2027-03-31; a class made since says it is
  the free class. `O` makes a second class. **Expect:** its card is Hudson, says no new students can
  join, and offers 「請求書での支払いを依頼する」 (opens an email with the class's name, ID and
  semester). A student entering that class's code sees 「このクラスは今、新しい学生を受け付けていません」.
  The owner runs the invoice SQL from 0057's header. **Expect:** the card turns olive and the
  student can join.
- [ ] 2.10 (0058, Stripe in **test mode**, `docs/stripe-setup.md` done) On a class without a plan,
  `O` reads the box above the buttons: this class for this semester, 3,000円（税込）, no renewal,
  the refund rule, links to 利用規約 and 特定商取引法に基づく表記. `O` taps 「カードで支払う（3,000円）」.
  **Expect:** Stripe's page in the app's language, ¥3,000, the class and semester (with years) in the
  item's name, and the refund line above the pay button. Pay with `4242 4242 4242 4242`. **Expect:** back on the
  class page, 「お支払いを確認しています」 at most for a few seconds, then the card is olive and says
  paid until the end of the semester; Stripe's webhook log shows 200; `private.payments` has one row
  with outcome `recorded`; a student can join. Tap Back to Stripe's page and pay again (or resend the
  event from Stripe). **Expect:** no second plan; a resent event is `duplicate`.
- [ ] 2.11 (pricing and 特商法, logged out) Open `/pricing` and `/legal` in ja and en. **Expect:**
  students free; first class each semester free; 3,000円（税込）; the refund rule worded the same on
  both pages; 「カードでのお支払いは準備中です」 while no Stripe key is set; on `/legal` the seller
  is the author's name (`SELLER_NAME`), with no ［準備中］ and no draft notice. The footer of `/`, `/privacy`, `/terms`,
  `/pricing` and `/legal` links all four pages; the landing FAQ's 「無料ですか？」 links to `/pricing`;
  設定 has 「料金・特定商取引法に基づく表記」. The terms' section 3 and the privacy policy's
  payment lines (集める情報, Stripe under 外部サービス, the 7-year records) are there.
- [ ] 2.12 (2027-01-01, needs 0074) A second class of `O`'s without a plan: open
  its join link as a new student. **Expect:** 「このクラスは今、新しい学生を
  受け付けていません」 and no 参加する; on `O`'s class page the card with the QR
  code says that the class has no plan, and 「プランを見る」 leads to it.

## 3. Project and tasks

- [ ] 3.1 `A` opens the board → start a project from a template (e.g. 発表).
  **Expect:** tasks appear, without owners; due dates not before today.
- [ ] 3.2 `A`, `B`, `C` each 「担当する」 one or more tasks. **Expect:** tasks
  group under each person; unclaimed ones stay under
  「担当が決まっていません」.
- [ ] 3.2b (2027-01-02, 0078) On a phone, press 「タスクを追加」 and switch to
  flight mode at once; if it says 「送信できませんでした」, connect again and press
  once more. **Expect:** the task is there once.
- [ ] 3.3 `A` adds a task: count, unit "words", goal 100. Another: count, unit
  "answers", goal 5. **Expect:** both appear under 「担当が決まっていません」 until claimed.
- [ ] 3.4 Team name: a student renames the team on the board. **Expect:** `O`
  sees the new name in チームの管理 and the summary. There each team is a folded
  card with its members' names; opening it shows the name field and the menus.
- [ ] 3.x (0047) `A` opens 「困っていると伝える」 on their own open task, types
  one line, 「伝える」. **Expect:** `B` sees 「困っています：…」 on that task;
  `B` has no way to clear it; `O`'s team board does not show it. `A` taps
  「解決した」, or finishes or hands over the task: the line is gone.
  (2027-01-02, 0077) `B` also has the card 「困っている仲間がいます」 on Home and
  near the top of the board and, with push on, 「Aさんがチームに助けを求めています」,
  without the line itself.
- [ ] 3.xx (2027-01-02, 0077) `A` gives a task to `B` with 「担当を変える」.
  **Expect:** nobody is chosen beforehand; over A's tasks it says 「…をBさんに
  渡しました」 with 「取り消す」, which brings it back. Given again and left
  alone: `B`'s Home says 「Aさんから受け取りました」, and within 15 minutes `B`
  gets one push, also for two tasks.
- [ ] 3.y (0049) `A` opens 設定 → 「お休みを伝える」, picks a day within 30
  days, 「伝える」. **Expect:** `B` sees 「○日までお休み」 under A's name in
  チームのようす; `O` sees nothing about it. 「取り消す」 removes it; a day in
  the past or more than 30 days ahead is refused.
- [ ] 3.z (2026-11-15) `A` and `B` open the board; `C` stays closed. **Expect:**
  チームのいま at the top of the board and Home says 「3人中2人がオンライン」,
  A and B first with a filled dot and 「オンライン：いま開いています」, C with a
  ring and the last day. `B` closes the app: within about 3 minutes B turns to
  オフライン for `A` without reloading. `A` turns オンライン表示 off in 設定:
  A's own strip says it is off, and `B` sees A as offline.

- [ ] 3.x (2026-11-16) On a phone, `A`'s own card on the board. **Expect:**
  each open task has one 「困ったとき・担当の変更」 row; opening it shows
  「困っていると伝える」 and 「担当を変える」. After flagging a task as stuck,
  「解決した」 shows on the task without opening anything. Under the card the
  note says memos are yours alone and totals are seen by the team and the
  teacher.

## 4. Logging

- [ ] 4.0 (0054) `A` logs ＋記録 on a counted task with a target until the total
  reaches it (e.g. 8 of 10, then +2). **Expect:** the task turns 完了 by itself;
  a card 「目標に届きました」 rises above the tab bar, the pod's peas pop in and a
  check stamps down, then it closes after ~5 s (閉じる closes it sooner). Logging
  more on a done task shows no card. With the phone's reduced motion on, the
  card appears without moving. Writing in Study Pods past a target shows the same
  card once the save finishes, and the board then says 完了 (0069). Reopen that
  task (進行中) and write a little more: it stays 進行中.
- [ ] 4.0c (0073) Write a few words in a script that says 未着手, and let Google
  count a linked file with something in it. **Expect:** both tasks say 進行中 on
  the board and on the teacher's.
- [ ] 4.0a (2026-12-26) `A` taps the round check beside one of their tasks.
  **Expect:** the check stamps in, the card 「完了しました」 says how many of the
  team's tasks are done, and the status says 完了. A second tap: 進行中, no card.
  Open the status menu: a white card with three rows in Chrome, the phone's own
  picker on an iPhone.
- [ ] 4.0b (2026-12-17) Close the app. Finish one of `A`'s counted tasks without
  opening it: type in its linked Google Doc until the target, or log offline
  and reconnect later. Then open the board. **Expect:** about half a second
  later the 「目標に届きました」 card plays once for that task (two at once say
  「ほか1件」); reopening the board doesn't play it again. On a phone that had
  never opened the board before, nothing plays the first time.
- [ ] 4.1 `A` ＋記録 on a counted task (chips, then 記録する). **Expect:**
  「記録しました」; the bar moves; teammates see the new total (live).
- [ ] 4.2 Double-tap 記録する quickly. **Expect:** one entry, not two.
- [ ] 4.3 Offline: phone in airplane mode, ＋記録. **Expect:** 「オフラインです。
  この端末に保存しました…」. Airplane mode off, open the board. **Expect:** the
  entry arrives once, within a few seconds.
- [ ] 4.3b (2026-12-31) As 4.3, but while `A` is in airplane mode `B` finishes
  the project. Airplane mode off. **Expect:** 「送れなかった記録があります」 with
  the task, the number, the memo and why; it is still there on Home, and gone
  after 「確認しました」.
- [ ] 4.3c (2027-01-01) Airplane mode, then share a check-in with a note.
  **Expect:** 「送信できませんでした…」 under the button and the note still there;
  airplane mode off, the same button sends it. Also: open the board, go to
  another app for a minute in airplane mode, come back. **Expect:** the board
  is still there, not the offline page.
- [ ] 4.4 「Study Pods で書く」 on a characters task with nothing logged: write
  two sentences, wait for 「保存しました」. **Expect:** the count on the board
  matches the editor's; teammates see the count, never the text.

- [ ] 4.5 (0063) `A` logs 1000 by mistake on a counted task with goal 10: it
  turns 完了. Board → 「編集」 on that task → 自分の記録 → 「直す」 → 3, 「記録を
  保存」. **Expect:** 「記録を直しました。目標に届かなくなったので、タスクは進行中に
  戻りました。」 and the right total on the board. 「削除」 on an entry asks first,
  then takes it off the total. On a task linked to Google, no 「直す」, only why.
- [ ] 4.6 (0063) `B` opens 「編集」 on `A`'s task. **Expect:** the name, goal and
  due day can be changed; no entries of `A`'s and no delete button. On a task
  nobody owns, 「このタスクを削除する」 asks first and then removes it.
- [ ] 4.7 (0063) Board → 「プロジェクトを編集」. **Expect:** name, deadline and
  check-in rhythm can be changed. With a teammate's work in the project, or one
  the teacher set up, a line says why it can't be deleted; a new project only
  `A` has touched can be deleted by `A`.

## 5. Google (0023, 0026, 0040; templates and one file per task, 2026-11-08)

Headings never count: only body text and tables do. So compare with Google
Docs' count of the body, not of the whole Doc when it has headings.

- [ ] 5.1 `A`: board → 「Google とつなぐ」 → consent (drive.file only).
  **Expect:** back on the board, 「Google とつなぎました。」; the Google card says
  each owner makes their own file (no 「グループのドキュメントをつくる」).
- [ ] 5.2 On `A`'s unlinked characters task: 「Google ドキュメントを使う」
  → 「すでにあるファイルとつなぐ」 → 自分のドキュメント → pick `A`'s Doc. **Expect:**
  within ~5 min (or on reopening the board) the count appears and matches
  Google Docs' character count without spaces, less any heading lines.
- [ ] 5.3 Link the "words" task → 「ドキュメントの英単語数」 → an English Doc.
  **Expect:** the number matches Google Docs' word count (Tools → Word count)
  within a word or two, less any heading lines.
- [ ] 5.4 Link the "answers" task → 「Google スプレッドシートの行数」 → the
  Form's responses Sheet. **Expect:** number of responses (header not counted).
  Submit one more Form response, reopen the board: +1.
- [ ] 5.5 Delete a response row in the Sheet. **Expect:** the total goes down
  by one at the next count.
- [ ] 5.6 Push the Sheet's count to the goal (5). **Expect:** the task turns
  完了 by itself (auto-done).
- [ ] 5.7 Link a count task to Slides. **Expect:** the slide count.
- [ ] 5.8 **Doc from a template.** A new characters task (ほかで書く) of `A`'s →
  「Google ドキュメントを使う」 → 「テンプレートから新しいドキュメントを作る」 →
  レポート → 「つくってつなぐ」. **Expect:** back on the board; the task shows
  Google ドキュメント「<task>（<A's name>）」 and 0 字; 「ドキュメントを開く」 opens a
  Doc with that name in `A`'s Drive, the task as its title and はじめに … おわりに
  as headings; it is shared with nobody. Type 10 characters under a heading
  and 5 into a heading line: the task shows 10.
- [ ] 5.9 **Slides from a template.** A count task of `A`'s (unit 枚) → 「Google
  のファイルを使う」 → テンプレート: 研究発表 → 「つくってつなぐ」. **Expect:**
  0 枚; the deck has a cover with the task's title and 背景 / 目的 / 方法 / 結果 /
  考察 / まとめ / 参考文献, and no blank first slide. After the first count the
  task says that a template slide counts once something besides its title is
  on it. Type into one slide's body, wait 2 minutes and go back to the board's
  tab: about 8 seconds later 1 枚, and the sentence is gone. Add an image to another: 2 枚. Add a new slide of your own: 3 枚.
  If 「つくってつなぐ」 shows an error instead, note the time: the server log has
  `createTaskSlides.write` with Google's reason.
- [ ] 5.10 **Sheet from a template.** Another count task of `A`'s → same card →
  アンケートの回答. **Expect:** 0; the Sheet's first row is 回答日 / 回答者 / 学年 /
  質問1–3 / 自由回答, bold and frozen. Fill two rows: 2.
- [ ] 5.11 **Change the file.** On the task from 5.8, 「ファイルを変える」 →
  「ほかのファイルに変える」 → pick the Doc from 5.2. **Expect:** the board shows
  the other Doc's name, and after the next count the task's number is that
  Doc's count (not the two added together).
- [ ] 5.12 `B` (a teammate) opens the board. **Expect:** `A`'s tasks show
  their numbers but no open or change buttons; the link page of `A`'s task
  has no 「新しくつくる」 card for `B`.
- [ ] 5.13 Settings → 「Google との連携を解除する」. **Expect:** linked tasks show
  「ファイルが読めなくなりました」 with the file's name at the next count, numbers so
  far kept.

## 6. Check-ins, timeline, order

- [ ] 6.1 `A` 「チェックインする」 with a note (try a starter prompt chip).
  **Expect:** it appears in 「みんなのチェックイン」; a second one in the same round is
  refused.
- [ ] 6.1b (0066) `A` 「ひと言を直す」 on their own card there, and saves other
  words. **Expect:** `B` and the teacher's board show the new words, the
  numbers stay the same, and `B` has no such button on `A`'s card.
- [ ] 6.2 タイムライン: open it. **Expect:** a bar per task with a due date; a
  late one in red; 「カレンダーに追加」 opens Google Calendar; the link at the
  bottom leads to 「カレンダーに予定を表示」 in 設定.
- [ ] 6.3 タスクの順番: set "B's task after A's task". **Expect:** 「待っています：…」
  on B's task until A's is done; a loop is refused.
- [ ] 6.4 Give one person 3+ more open tasks than another. **Expect:** the
  re-balance hint appears.

- [ ] 6.1c (2027-01-02, 0078) After `A` has shared, change プロジェクトを編集 →
  チェックインの間隔. **Expect:** `A` isn't asked again, `B` still is, and what
  `A` shared stays in the list.
- [ ] 6.5 (2027-01-01) After three rounds or more: 「みんなのチェックイン」 → the
  button to the round before, twice. **Expect:** each round with its date and
  the way on and back; only this round and the last can be asked for or edited.

## 7. Meetings

- [ ] 7.1 `A` creates a poll: pick 3 times in the table, deadline 1 day.
  **Expect:** the table's first day is today (tomorrow after 21:30); then the
  poll page with the vote grid.
- [ ] 7.1b (2026-11-16, 0052; needs push on for `B` and `C`, section 8) right
  after 7.1. **Expect:** `B` and `C` get 「Aさんが打ち合わせの日程調整を始めました。
  都合を答えましょう」 within a few seconds (between 23:00 and 7:00 it waits
  until 7:00); tapping it opens the poll. `A` gets nothing. Someone who already
  answered before the push went out gets nothing either.
- [ ] 7.2 `B` and `C` vote. **Expect:** tallies update; the best time is marked.
- [ ] 7.2b (2027-01-01) Before `B` has answered every time. **Expect:** `B`'s
  Home says 「あなたの返事を待っています」 with the poll and how many times are
  left; after the last answer it is gone, and the board's card says
  「回答済みです」, also while another meeting is fixed.
- [ ] 7.3 Confirm a time. **Expect:** the board's 次の打ち合わせ card shows it;
  Google Calendar and .ics links work; 打ち合わせのメモ saves and shows who
  updated it.
- [ ] 7.3b (2027-01-02, 0076; needs push on for `B`) right after 7.3.
  **Expect:** `B` gets 「打ち合わせの日時がきまりました：…」 with the time and not
  the title; tapping it opens the meeting. `A`, who set it, gets nothing. Then
  `A` taps 「この打ち合わせをとりやめる」: it asks first. After 「とりやめる」 `B` gets
  「…の打ち合わせは、とりやめになりました」, `B`'s board says so under
  「前回から変わったこと」, and the page names `A`.
- [ ] 7.3c (2027-01-02, 0077) 「この日時にきめる」. **Expect:** it asks first. On
  the fixed meeting, 「日時を変える」 offers the poll's other times and any other.
  After the change `B` gets 「打ち合わせの日時が変わりました：…」, and the notes and
  answers are still there.
- [ ] 7.x (2026-11-15) Open poll with `A`, `B`, `C` answering differently.
  **Expect:** each time lists names under 行ける / なんとか / 行けない with a bar,
  and under 未回答 whoever answered other times but not this one; the top card
  names a time everyone can make, or the best time and who it leaves out; 並び順 switches between 日時順 and おすすめ順; on a
  laptop a table shows times down and people across; picking a time under
  打ち合わせの日時 says who can't come before 「この日時にきめる」. A time that has
  passed is only named in a line below the list.
- [ ] 7.4 (2027-01-01) The day after a fixed meeting: board → 打ち合わせ.
  **Expect:** it is under 「これまでの打ち合わせ」, 「メモあり」 if it has notes, and
  opens to the notes and the quick task, without the vote.

## 8. Push (phone)

- [ ] 8.1 Settings → 「通知を受け取る」 on (iPhone: from the home-screen app).
  **Expect:** permission prompt, then on.
- [ ] 8.2 `B` sends `A` a 声かけ. **Expect:** a push on `A`'s phone within a
  minute (unless 23:00–07:00 JST: then at 07:00).
- [ ] 8.2b On Home, `B` presses `A`'s card in チームのいま. **Expect:** a popup
  「Aさんに声をかける」; after 送る it says 声かけを送りました. `B`'s own card
  does nothing. On an iPhone: the popup opens without the keyboard, a ready
  message fills the box in one tap, and after tapping the box the name, the
  box and 送る all stay visible above the keyboard. With both apps open, both read オンライン; an hour after `A`
  closes the app, `A` reads 今日開きました, not まだ開いていません.
- [ ] 8.2c (2027-01-01) On the page with everyone's check-ins, `B` presses
  「Aさんに声をかける」 while `A` hasn't shared. **Expect:** the same popup.
- [ ] 8.3 Tap the push. **Expect:** it opens the app at 声かけ (or the board for
  board pushes), never anywhere else.
- [ ] 8.3b (2027-01-02, 0078) `A`'s team has two projects, and `A`'s board shows
  the second one. `B` gives `A` a task of the first. **Expect:** tapping the push
  opens the board of the first project. Also after logging in again first. The
  links of due dates and check-in days in the private calendar do the same.
- [ ] 8.x (0048) Give `A` a task due tomorrow, with push on. **Expect:** at
  09:00 JST the next morning `A`'s phone shows 「「…」の期限は明日です」 once
  (with a check-in due the same day, one notification that says both: 0077);
  `B` gets nothing; a done task or a task with no owner sends nothing.

## 9. Teacher milestones and team view

- [ ] 9.1 `O` adds a 目安 "30% by <a date next week>". **Expect:** students see
  it under the project's %; `O` sees "n/m teams reached".
- [ ] 9.2 `O`'s team summary: **Expect:** each team's %, on track / behind (未開始 until something is logged),
  last activity, check-ins this round, member names; CSV download opens in
  Excel without garbled Japanese.

## 10. Finish and wrap-up

- [ ] 10.1 `A` 「プロジェクトを完了する」 (confirm). **Expect:** the board shows
  the start form and 「これまでのプロジェクト」; editing old tasks is refused.
  (2027-01-02, needs 0075) The question says how many tasks aren't done. `B`'s
  Home says 「「○○」は完了しました」; 「まとめを見る」 → 「このプロジェクトを再開する」
  puts it back for everyone. Finish it again.
- [ ] 10.2 Open the finished project's まとめ. **Expect:** tasks, owners, final
  numbers, each member's done/owned and check-ins.
- [ ] 10.3 「このタスクで新しいプロジェクトを始める」. **Expect:** a new project
  with the same tasks, no owners, no progress.

- [ ] 10.4 (2026-12-26) A project whose deadline was yesterday, on the board
  and on Home. **Expect:** the card 「締め切りを過ぎました。プロジェクトは終わりましたか？」
  and no check-in button. 「まだ続ける」 with a new day: the card goes and
  check-ins are back.

## 11. Leaving and deleting

- [ ] 11.1 `C` leaves the team. **Expect:** C's tasks move to 「担当が決まっていません」 with their
  numbers kept.
  (2027-01-02) A task `C` had finished has no 「担当する」, 「みんなに割りふる」 leaves it
  alone, and `O`'s team board says 「担当なし」.
  (2027-01-02, needs 0075) A task `C` wrote in Study Pods: `A` takes it, sees the count
  but no text, and logs on it with ＋記録. Someone alone in a team reads, before
  leaving, that the team and its project go too.
- [ ] 11.2 `C` deletes the account (Settings → アカウントを削除, type 「削除」).
  **Expect:** signed out, landing page; `O`'s student count drops by one.
- [ ] 11.2b (0067) `A`: 設定 → 「自分のデータをダウンロード」, on a phone too.
  **Expect:** one text file with `A`'s name, email, tasks, entries with memos,
  check-ins and writing; no teammate's name or data. On an iPhone, also from
  the installed app: the file opens or can be saved to Files.
- [ ] 11.2c (2027-01-02) Logged in as `A`, open `/login` by hand. **Expect:** Home, not
  the login form, and an entry still waiting to be sent goes out.
- [ ] 11.3 Sign out of `A` with something queued offline or an unsaved draft.
  **Expect:** a warning first.

- [ ] 11.4 (0064) `C` opens the class page → 「このクラスを抜ける」 at the
  bottom. **Expect:** it says what happens to the team and tasks; afterwards
  the class is gone from Home and クラス, C's tasks are 「担当なし」 and the
  numbers stay. `C` joins again with the class code.
- [ ] 11.5 (0064) `O`: class page → 「クラスの設定へ」. Correct the class name.
  **Expect:** students see the new name. 「学生をクラスから外す」 → `C` → C no
  longer sees the class.
- [ ] 11.6 (0064) `O` 「このクラスを終了する」. **Expect:** a notice on every page
  of the class, 「終わったクラス」 on クラス, no invite link; `C` can't join with
  the code and is told why; `A`'s board still works. 「クラスを再開する」 undoes it.
- [ ] 11.7 (0064) `O` makes a new class and deletes it again while it is empty.
  **Expect:** it is gone. A class with students shows no delete.

- [ ] 11.8 (0065) `O` removes `C`, then 「戻れないように、新しいコードにする」 →
  「新しいコードにする」 → confirm. **Expect:** a new link and QR; `C` can't come
  back with the old class link or the old team link; `A` and `B` stay in the
  class and see a new team code on the board. The new link works.

## 12. Security headers (2026-12-25)

On a computer in Chrome, with DevTools → Console open. The full
Content-Security-Policy only reports: a line that names it means the policy
is missing something, not that the app is broken.

- [ ] 12.1 Log in with the code, open the board with a teammate online.
  **Expect:** the teammate shows as online; no console line mentions
  「Content Security Policy」.
- [ ] 12.2 Link a task to a Google Doc, a Slides file and a Sheet with the
  picker (5.2, 5.4). **Expect:** the picker lists the files and picking one
  works, as before. Copy any console line that mentions 「Content Security
  Policy」.
- [ ] 12.3 Push on a phone (8.2, 8.3) still arrives and opens the app.
- [ ] 12.4 Invite cards: コピー and the share button still work.
- [ ] 12.5 (0070) Leave a 声かけ notification unread and let a teammate start a
  poll. **Expect:** two notifications; the 声かけ stays.

## 13. Motion on an iPhone (2026-12-31)

The browser tests can't see Safari. Reduce Motion off (設定 → アクセシビリティ → 動作).

- [ ] 13.1 Tap through the four tabs. **Expect:** the old page stays until the
  new one is there, never two pages over each other; grey boxes only on a slow
  connection. From about two seconds after opening the app, each tab opens at
  once, also the first time.
- [ ] 13.2 On the board (not Home, whose labels can't be tapped), tap the status
  of a task of mine. **Expect:** our list fades in, both arms of the arrow are
  the same length and it flips over. Choosing 進行中 changes the status, also
  after a reload.
- [ ] 13.3 Open and close 「クラスに参加」, a 声かけ from a teammate's name, and
  the class switcher (two classes). **Expect:** each moves in and out softly.
- [ ] 13.4 Turn Reduce Motion on and repeat 13.1–13.3. **Expect:** nothing
  moves, everything still works.

## After

- Count `auth.users` again if you used new test addresses; run
  `docs/demo-reset.md` (dry run first) for a clean demo.
- Logged-in accessibility: Lighthouse in Chrome DevTools on the board, the
  class page and Settings (CLAUDE.md: never with a captured session).
