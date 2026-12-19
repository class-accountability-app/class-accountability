# Stripe setup (card payments for the class plan, 0058)

Teachers pay ¥3,000 per extra class per semester by card on Stripe Checkout. Students never pay. This page is the author's checklist; Claude can't do these steps (no Stripe account, and api.stripe.com isn't reachable from its sessions).

**Do everything in test mode first.** Switch to live mode only after smoke test 2.10 passes in test mode and the public pages (`/pricing`, `/legal`, the terms' payment section, the privacy policy) are merged.

## Going live: the whole list

Everything in the app is ready. These are the only steps left, in order:

1. **Merge** #165 (terms), #166 (0057), #167 (0058) and the pricing/legal PR, in that order.
2. **Dry run, then apply** 0057 and 0058 on Supabase, with `rls_class_plans.sql` and `rls_class_payments.sql` (ask Claude; it runs them only with your go-ahead).
3. **Stripe account** in test mode: "Steps" 1–3 below.
4. **Deploy `stripe-webhook`** and add the webhook: "Steps" 5–6.
5. **Redeploy Vercel** and run smoke test 2.10 with the test card.
6. **Your name on `/legal`.** Set `SELLER_NAME` in `lib/legal.ts` to your real name as the 特定商取引法 requires (an individual's name can't be left out; address and phone stay "disclosed on request"), in a PR. Until it is set, a **live** key shows no card button: the app refuses real money while `/legal` says ［準備中］. Test keys work regardless.
7. **Stripe's public details** (Settings → Business → Public details): the statement descriptor (e.g. `STUDY PODS`), the support email `contact@study-pods.org`, and the website `https://www.study-pods.org` with its terms (`/terms`), privacy (`/privacy`) and 特商法 (`/legal`) pages. Stripe Japan reviews the 特商法 page before live payouts.
8. **Live mode:** "Steps" 9.

Invoices need none of this: the Plan card's 「請求書での支払いを依頼する」 works today. Make the 見積書, 請求書, 納品書 and 領収書 with `docs/invoices/invoice.html` (how: `docs/invoices/README.md`), and add the `invoice` plan by SQL once the transfer arrives (see the header of `0057_class_plans.sql`).

## How it fits together

1. The teacher taps 「カードで支払う」 on the Plan card. `startCardPayment` (Next.js server, `STRIPE_SECRET_KEY`) creates a Checkout Session for one class and semester and sends the browser to Stripe.
2. The teacher pays on Stripe's page. Stripe asks for the email itself; the app sends no email or name.
3. Stripe calls the `stripe-webhook` Edge Function. It checks Stripe's signature (`STRIPE_WEBHOOK_SECRET`) and calls `record_class_payment()` with the service role, which writes the ledger (`private.payments`) and gives the class a `paid` plan.
4. The teacher lands back on the class page (`?paid=1`); the card turns olive once the webhook has landed.

The Next.js server never holds the Supabase admin key, and the Edge Function never holds the Stripe secret key.

## Steps

1. **Account.** Create a Stripe account (Japan) in the author's name. Fill in the business details Stripe asks for; for a sole proprietor this is the author. The 特定商取引法 page (`/legal`, PR 3) must match what you enter.
2. **Receipts.** Settings → Customer emails → turn on "Successful payments", so every payer gets a receipt from Stripe.
3. **Keys (test mode).** Developers → API keys. Put the **secret key** (`sk_test_…`) in Vercel as `STRIPE_SECRET_KEY` (Production and Preview, never `NEXT_PUBLIC_`). A restricted key (`rk_test_…`) with only "Checkout Sessions: write" also works and is safer. Never paste a key into a chat, an issue or the repo.
4. **Apply the migrations** 0057 and 0058 (after a dry run with `rls_class_plans.sql` and `rls_class_payments.sql`).
5. **Deploy the Edge Function** `stripe-webhook` with `verify_jwt = false` (Stripe's signature is the authentication).
6. **Webhook.** Developers → Webhooks → Add endpoint:
   - URL: `https://<project ref>.supabase.co/functions/v1/stripe-webhook`
   - Events: `checkout.session.completed` and `checkout.session.async_payment_succeeded`, nothing else.
   - Copy its **signing secret** (`whsec_…`) into Supabase → Edge Functions → Secrets as `STRIPE_WEBHOOK_SECRET`.
7. **Redeploy** the Vercel project so it reads `STRIPE_SECRET_KEY`. The card button appears on a class without a plan.
8. **Test** with smoke test 2.10 (card `4242 4242 4242 4242`, any future date, any CVC).
9. **Live mode.** Repeat steps 3, 6 and 7 with the live key and a live webhook endpoint.

## When something goes wrong

- **Paid but the class has no plan.** Check the webhook's delivery log in Stripe (status 200 = received). Then, in the SQL editor:
  `select stripe_session_id, outcome, term_start, amount, paid_at from private.payments order by paid_at desc limit 20;`
  An outcome other than `recorded` means the payment bought nothing (the class was already covered, the amount or currency was wrong, or the class was gone): refund it in Stripe.
- **Refunds.** The rule (on `/pricing`, `/legal`, the terms and the Plan card): a full refund while no new student has joined the class since the payment; after that, only a double payment or a semester lost to our fault. To check a request, in the SQL editor (read-only):
  ```sql
  select p.stripe_session_id, p.paid_at, p.outcome,
         (select count(*) from public.class_memberships m
           where m.class_id = p.class_id and m.joined_at > p.paid_at) as joined_since
  from private.payments p
  where p.class_id = '<class id>'
  order by p.paid_at desc;
  ```
  `joined_since = 0` means the refund is owed. Refund in Stripe's dashboard (Payments → the payment → Refund); the app never calls Stripe for it. Refunding does not remove the plan. If it should, remove it by SQL: `delete from public.class_plans where class_id = '<class id>' and kind = 'paid' and term_start = '<term start>';` (one row; check it first with `select`).
- **The card button is missing.** `STRIPE_SECRET_KEY` is unset or not in the `sk_`/`rk_` format, the deployment predates it, or it is a live key and `SELLER_NAME` in `lib/legal.ts` is still empty.
