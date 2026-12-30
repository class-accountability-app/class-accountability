# Plan: monetization and marketing (draft)

> **Draft, not decided.** Written with the author on 2026-12-17 as a starting point for discussion. Nothing in the product changes because of this file. Log each decision in the Notion decision log as it is made, then update this file.
>
> **Decided on 2026-12-18 (the author):** monetization starts now, without waiting for the pilot to end (this overrides "don't charge during the pilot" in sections 1, 6 and 8).
> - **Free:** one active class per teacher per semester (April–September, October–March), every feature. Students never pay.
> - **Class plan:** ¥3,000 per extra class per semester, by card (Stripe Checkout, PR 2) or by invoice.
> - **Department license:** per teacher account, by invoice, switched on by the project owner with SQL.
> - **Existing classes, the pilot's included:** free through 31 March 2027, without using up the teacher's free class.
> - **A class without a plan** keeps working for its students; it only takes no new ones.
> - **Refunds:** in full while no new student has joined the class since the payment; afterwards only a double payment or a semester lost to our fault. No auto-renewal; prices include tax.
> - **利用規約** in force from 1 January 2027; disputes go to the district court of the operator's address (decided 2026-12-19).
> - **Invoices:** `docs/invoices/invoice.html` makes the 見積書, 請求書, 納品書 and 領収書 (the 適格請求書 lines only with a T-number).
> - **特商法 page:** the seller is the author by legal name, as an individual (`SELLER_NAME` in `lib/legal.ts`, 2026-12-25); address and phone are "disclosed on request". Without the name a live Stripe key shows no card button.
> - Built in three PRs: 1) the database rules and the teacher's Plan card (migration 0057), 2) Stripe card payments (0058, setup in `docs/stripe-setup.md`), 3) `/pricing`, `/legal` (特商法), the terms' payment section, the privacy policy and the FAQ.
> - Still the author's to do before the first payment: a Stripe account, Vercel Pro, Supabase Pro (until then, backups by hand: `docs/backup.md`), the 特商法 details, the tax office (開業届, インボイス), and the university's rules on owning capstone work.
>
> The author's starting answers (2026-12-17):
> - **Goal:** cover the running costs and stay small.
> - **Who pays:** teachers and universities, never students.
> - **Budget:** about ¥0–5,000 a month at the start.

Prices, limits and legal rules below come from the sources at the end, looked up on 2026-12-17. Anything marked **(check)** must be confirmed against the primary source before money changes hands.

---

## 1. Recommendation in one paragraph

Keep Study Pods **free for every student, forever**. Earn from **teachers and departments** who use it in more than one class, priced to cover hosting: about ¥85,000 a year once the paid plans are needed. Market **through teachers first**, because one teacher brings a whole class, and **through the product's own team invites**, because students bring their teammates (the LINE share and QR code are already built). Spend ¥0 on ads until the pilot shows teams finishing their projects. Don't charge anyone until the pilot and its research are over, and the legal pages (利用規約, 特商法表記) exist.

---

## 2. What it costs to run, and the constraints found

| Item | Today | When charging | Notes |
|---|---|---|---|
| Vercel (hosting) | Hobby, free | **Pro, about $20/month** | Hobby is for non-commercial personal use only. Any commercial use needs Pro or Enterprise. |
| Supabase (database, auth, functions) | Free | **Pro, $25/month** | Free projects pause after a week of inactivity and have small caps (500 MB database, limited egress). Pro does not pause and has a spend cap on by default. Realtime connection limits per plan: **(check)** on the pricing page. |
| Email (Resend) | Free tier | Free tier | 3,000 emails a month **and 100 a day** (checked 2026-12-30). Too few for a big class's first day: the paid plan for that month (`docs/auth-email/README.md`, section 5). |
| Google Cloud | Free | Free | `drive.file` is a non-sensitive scope, so there is no full OAuth verification and no 100-user cap. Google may still ask for a basic brand check of the consent screen. |
| Domain | study-pods.org | Same | Yearly renewal. |

- **The total when charging:** about **$45 a month (about ¥7,000 at ¥155/$), or about ¥85,000 a year**, before card fees.
- **Against the budget:** that is above the ¥5,000 budget, so the move to Pro should happen **when the first payment arrives**, or when the free limits come near, not before.
- **Risk while free:** a quiet week (for example the spring break) could pause the Supabase project. Check the dashboard for a pause warning before each break.

---

## 3. Monetization options compared

| Option | Fit for Study Pods | Effort | Risk | Verdict |
|---|---|---|---|---|
| **Teacher / department plans** (institution pays) | High. Teachers already run the class side, and universities buy software this way. | Medium: invoices, simple plan limits | Slow sales cycles tied to the April fiscal year | **Recommended** |
| Student premium (monthly) | Low. Students have many free tools (Google Classroom, Notion, LINE groups, Penmark), and a team would split into paying and non-paying members. | Medium | Low conversion; fairness inside a team | Not now |
| Ads | Very low | Low | Breaks the privacy promise and the research consent. Google's API user-data policy forbids using data from Google APIs for advertising. | **Avoid** |
| Selling data or "insights" | None | — | Breaks the privacy policy and RLS's whole point | **Never** |
| Grants, contests, sponsorship | Medium | Medium (applications) | Usually one-off | Yes, as a bridge |
| Donations (e.g. GitHub Sponsors) | Low | Low | Very small amounts | Optional |
| Affiliate links, textbook sales | None | — | Off-brand | No |

**Why institutions pay:** the common edtech pattern is that users get it free and institutions pay for scale. Free for teachers first worked for Chalk and Delta Math: their revenue came from school licences, not from individual subscriptions. A student-built tool that gets adopted but never asks an institution for money tends to stay unpaid; Engrade is the example.

**Where to look for grants and contests:** the university's own entrepreneurship or student-startup programmes, and student business contests.

---

## 4. Recommended pricing: hypotheses to test, not prices yet

Price by **scale**, never by taking features away from students. Everything a student uses stays in every plan.

| Plan | Who | What | Draft price |
|---|---|---|---|
| **Free** | Any teacher | 1 active class at a time, every feature, unlimited students | ¥0 |
| **Class plan** | A teacher with more classes | Each extra class per semester; card or invoice | about ¥3,000–5,000 per class per semester |
| **Department / site license** | A department or university | Unlimited classes, invoice payment, help setting up, faster answers | from about ¥50,000 a year |

- **Break-even:** about 20 paid class-semesters a year, or 2 department licenses, covers ¥85,000.
- **Benchmarks** for Japanese university software:
  - Flat annual site licenses: about ¥88,000–440,000 a year in the examples found (IPSJ, Datapacific).
  - Per-student prices: a few hundred to about two thousand yen a year.
  - Study Pods' draft prices sit at the low end on purpose: it is new and has one pilot behind it.
- **How universities pay:** by invoice (請求書払い) and bank transfer, not by card. Expect requests for 見積書 (quote), 納品書 and 請求書. Some ask for a qualified-invoice registration number (インボイス). Budgets follow the April–March fiscal year. A teacher can often pay a small amount from their own research or class budget (校費) without a tender **(check with the university's purchasing rules)**.
- **Before setting a number,** interview 5–10 teachers:
  - What would you pay for this?
  - At what price would you doubt its quality?
  - At what price is it too expensive?
  - Who would approve it?

---

## 5. Marketing plan (¥0–5,000 a month)

### Positioning
- **Japanese:** 「グループ課題を、チームで分けて、最後まで終わらせる。」 (the existing hero)
- **For teachers:** "Your students' group projects, finished together. Shared tasks, progress counted automatically, no chat, no ranking, and privacy by design."
- **Buyers and users:** teachers decide and pay; students use it and pull their teammates in.

### Channels, in order of value per hour
1. **A pilot case study.** Once the pilot ends, and with consent, write one page:
   - how many teams finished their project, check-ins shared, and how much progress was counted from Google automatically (counts only, from the research functions);
   - one quote from the teacher.
   
   This is the most persuasive thing to show other teachers.
2. **Teacher to teacher.**
   - Ask the pilot teacher to introduce two or three colleagues.
   - Make a one-page Japanese PDF for teachers (what it is, what students and teachers see, what it costs).
   - Record a 3-minute demo video and offer a 15-minute online demo.
   - Ask for a short slot in a faculty development (FD) session.
3. **The product's own loops (already built).**
   - The team invite with the LINE share and the copyable message, and the class join QR code.
   - Measure how many invites become members.
   - Every new class a teacher opens brings 20–60 students at once.
4. **Instagram first, then X.** Among Japanese university freshmen in 2026, LINE is used by 99%, Instagram by 86%, X by 77% and TikTok by 54%, and Instagram has overtaken X.
   - Short reels and carousels, such as how a group project is split into tasks, or what a check-in looks like.
   - Same voice as the brand guide (`docs/brand.md`).
   - LINE is where students talk, which is why the invite already shares to LINE.
5. **Search content on study-pods.org.** A few evergreen Japanese articles: グループワークの進め方, 役割分担のコツ, フリーライダー対策, 進捗共有のやり方. Each ends with the product.
6. **Academic.** Present the capstone results where university staff gather:
   - the Japan Society for Educational Technology (JSET);
   - the Japanese Society for Information and Systems in Education (JSiSE);
   - the AXIES annual conference on university ICT, held in December (2026: Hiroshima, about 2,000 participants).
   
   The research gives the product credibility. A paper costs little; a booth at EDIX does not and isn't worth it at this budget.
7. **On campus.** A printed flyer or poster in the first week of each semester (April and October). Ask the co-op (生協) or student affairs where posting is allowed.

### Calendar
| When | What |
|---|---|
| January–February | Teachers write syllabi for April. Send the PDF and offer demos. |
| March | Set up classes with the teachers who said yes. |
| April, October | Semesters start: flyers, Instagram, the class QR on the first day. |
| July, January | Projects end: ask for quotes and case studies. |
| December | The AXIES conference; submissions are due much earlier **(check)**. |

---

## 6. What to avoid

**Monetization**
- **The pilot:** don't charge during the pilot or while research data is being collected, and never charge the pilot class. The privacy policy tells students that using Study Pods and opting out of research have no effect on grades, and money must not complicate that.
- **Data:** no ads, no data sales, no affiliate links.
- **Students:** never paywall something students already use, which would break teams.
- **Order of steps:** don't charge before these are in place:
  - 利用規約 (terms of service) and the 特定商取引法 disclosure page. The address can be "disclosed promptly by email on request" rather than printed.
  - Vercel Pro (Hobby forbids commercial use).
  - Supabase Pro (no pausing).
  - A way to issue invoices.

**Marketing**
- **No paid ads** before the product shows retention.
- **Label paid posts:** any post that was paid for or gifted (even a free plan in exchange for a post) must be labelled 広告 or PR. This is the stealth-marketing rule (ステマ規制) under the Act against Unjustifiable Premiums and Misleading Representations (景品表示法), in force since October 2023.
- **No unsupported claims:** no "No.1", no invented testimonials, and no overstated research results (景品表示法).
- **Teachers' view:** never blur what teachers can see. The teacher's read-only board (0046) must be described exactly as the privacy policy does.
- **Cut features:** no gamification, rankings or chat "for marketing". They were cut on purpose (CLAUDE.md, Scope).
- **Spam:** no spam DMs, and no buying followers.

**Ownership**
- Before selling anything built for the capstone, check the university's rules on who owns student work (intellectual property) and the research-ethics approval for the pilot.

---

## 7. What to look for: metrics and signals

All of these come from counts only, as the privacy policy promises. Most already exist in the research functions (0020, 0041), or can be added the same way: weekly, suppressed below 5.

| Signal | Why it matters |
|---|---|
| **Activation:** a team formed, a project started and a first progress entry within 7 days of joining a class | Shows whether setup is easy enough |
| **Weekly active teams** | The core usage number |
| **Share of teams that reach their deadline with most tasks done** | The product's promise |
| **Google auto-logging rate** (0041) | Is "almost no effort" real? |
| **A teacher uses it again the next semester** | The strongest sign someone will pay |
| **A teacher asks for a second class** | A direct buying signal under the draft pricing |
| **New teachers arriving through a colleague** | Whether word of mouth works |
| **Team invites accepted** | Whether the viral loop works |
| **Monthly cost per active student, and distance to the free limits** | When to move to Pro |
| **Support messages per class** | Whether a solo author can carry more classes |

- **For the website:** Vercel Web Analytics is cookieless and enough to tell which channel brings visitors to study-pods.org. Add it only after updating the privacy policy **(check what it records)**.

---

## 8. Phased roadmap

| Phase | When | What | Done when |
|---|---|---|---|
| **0 · Pilot** | Now until the pilot ends | No charging. Gather evidence (section 7). Check the university's rules on ownership and research ethics. Draft 利用規約. Keep the research clean. | The pilot ends with numbers and, ideally, a teacher's quote |
| **1 · Prepare** | January–March 2027 | Case study. Teacher PDF and demo video. A "for teachers" section on the landing page. 5–10 teacher interviews on price. A waitlist for teachers (a Google Form, like the feedback form). | 3 or more teachers ready for April |
| **2 · First revenue** | April 2027 semester | New teachers' first class is free; announce the class plan. Move to Vercel Pro and Supabase Pro when the first payment arrives or the limits come near. Decide on 開業届 (registering as a sole proprietor) and invoice registration with the tax office. Publish 利用規約 and the 特商法 page. | The first paid class or department, and hosting paid by revenue |
| **3 · Review** | October 2027 | Offer the first department license. Compare prices with the metrics and interviews, and adjust. | Costs covered for a year |

---

## 9. Product work this plan will need later (not now)

Each item becomes its own plan and PR when Phase 2 starts.

- **Plan limits in the database,** for example the number of active classes per organizer, enforced by a trigger like every other rule (CLAUDE.md rule 3). They are never only hidden in the UI.
- **A billing record per class or organizer.** Who paid, for which semester, and how (card or invoice).
- **Card payments via Stripe Billing** (3.6% per domestic card payment at the time of writing **(check)**). Universities pay a manual invoice by bank transfer instead.
- **Pages:** `/terms` (利用規約) and `/legal` (特定商取引法に基づく表記), both in ja and en. A first draft of `/terms` exists since 2026-12-17 (no payment terms yet); `/legal` is still to do.
- **Privacy policy:** add what is kept about payments (no card numbers: Stripe holds them).
- **A "for teachers" landing section** and a demo class with sample teams, so a teacher can see the board before signing up.
- **The FAQ's 「現在は無料で使えます」** becomes "free for students; teachers' first class free".

---

## 10. Open questions for the author

1. What do the university's rules say about owning and selling work built for the capstone?
2. Will the pilot teacher give a quote and introduce colleagues?
3. Register as a sole proprietor (個人事業主) and for invoices, or wait until revenue is real? Ask the tax office or a tax adviser.
4. Which conference fits the capstone write-up best, and when are its submissions due?
5. Is "1 class free" the right free limit, or should the limit be a number of students?

---

## Sources (looked up 2026-12-17)

- **Hosting**
  - Vercel, fair use guidelines (Hobby is non-commercial only): https://vercel.com/docs/limits/fair-use-guidelines
  - Vercel, Hobby plan: https://vercel.com/docs/plans/hobby
  - Supabase, pricing: https://supabase.com/pricing
  - Supabase, billing: https://supabase.com/docs/guides/platform/billing-on-supabase
- **Google**
  - Unverified apps and the 100-user cap: https://support.google.com/cloud/answer/7454865
  - Choose Google Drive API scopes (`drive.file` recommended, non-sensitive): https://developers.google.com/workspace/drive/api/guides/api-specific-auth
- **Payments and law**
  - Stripe Japan pricing: https://stripe.com/jp/payments/pricing
  - Stripe, how to create a 特定商取引法 disclosure page: https://support.stripe.com/questions/how-to-create-and-display-a-commerce-disclosure-page?locale=ja-JP
  - Stripe, running a subscription business as an individual in Japan: https://stripe.com/jp/resources/more/subscription-business-startups-in-japan
  - An example of "address disclosed on request": https://www.anthropic.com/legal/acst-disclosure/jp
- **Pricing benchmarks**
  - IPSJ, site license for universities: https://www.ipsj.or.jp/e-library/sitelicence.html
  - Datapacific, U-Assist prices: https://www.datapacific.co.jp/u-assist/price/index.html
- **Channels**
  - SNS use by new university students, 東京工科大学 2026: https://webtan.impress.co.jp/n/2026/05/19/52637
  - The same survey, 2025: https://webtan.impress.co.jp/n/2025/05/19/49202
  - AXIES annual conference 2026 briefing: https://axies.jp/_media/2026/04/AXIES2026CFE_briefing_20260723.pdf
  - EDIX Tokyo 2026 report: https://www.softbank.jp/business/content/blog/202607/edixtokyo2026-seminar
- **Edtech go-to-market**
  - Education Week on freemium for teachers: https://www.edweek.org/policy-politics/startups-target-teachers-as-consumerization-of-education-emerges/2012/12
  - Reach Capital on bottom-up edtech: https://www.reachcapital.com/?p=5814
  - SaaS Club interview (Chalk): https://saasclub.io/108
- **Competitors and alternatives**
  - Penmark on the App Store: https://apps.apple.com/JP/app/id1440444406
