# Stripe setup (card payments for the class plan, 0058)

Teachers pay ¥3,000 per extra class per semester by card on Stripe Checkout. Students never pay. This page is the author's checklist; Claude can't do these steps (no Stripe account, and api.stripe.com isn't reachable from its sessions).

**Do everything in test mode first.** Switch to live mode only after smoke test 2.10 passes in test mode and the public pages (`/pricing`, `/legal`, the terms' payment section, the privacy policy) are merged.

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
- **Refunds** happen only in Stripe's dashboard. Refunding does not remove the plan; if it should, the owner changes the plan by SQL.
- **The card button is missing.** `STRIPE_SECRET_KEY` is unset or not in the `sk_`/`rk_` format, or the deployment predates it.
