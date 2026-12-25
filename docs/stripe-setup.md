# Stripe setup (card payments for the class plan, 0058)

Teachers pay ¥3,000 per extra class per semester by card on Stripe Checkout. Students never pay. This page is the author's checklist: the account and the keys are the author's to handle, never pasted into a chat.

**Do everything in a Stripe sandbox (test mode) first, on a Vercel preview, never on www.study-pods.org.** Stripe's test card numbers are public, so a test key on the live site would let any teacher "pay" with one and get a real plan. Switch to live mode only after smoke test 2.10 passes in test mode and the public pages (`/pricing`, `/legal`, the terms' payment section, the privacy policy) are merged.

## How it fits together

1. The teacher taps 「カードで支払う」 on the Plan card. `startCardPayment` (Next.js server, `STRIPE_SECRET_KEY`) creates a Checkout Session for one class and semester and sends the browser to Stripe.
2. The teacher pays on Stripe's page. Stripe asks for the email itself; the app sends no email or name.
3. Stripe calls the `stripe-webhook` Edge Function. It checks Stripe's signature (`STRIPE_WEBHOOK_SECRET`) and calls `record_class_payment()` with the service role, which writes the ledger (`private.payments`) and gives the class a `paid` plan.
4. The teacher lands back on the class page (`?paid=1`); the card turns olive once the webhook has landed.

The Next.js server never holds the Supabase admin key, and the Edge Function never holds the Stripe secret key.

## Steps

Already done: the migrations 0057 and 0058 are live, and the `stripe-webhook` Edge Function is deployed (2026-12-25, `verify_jwt = false`: Stripe's signature is the authentication). Until step 3 it refuses every call.

### Test (no real money, no identity check needed)

1. **Account.** Create a Stripe account (Japan) in the author's name and open its sandbox (test mode). Turn on two-step login with a passkey or an authenticator app.
2. **Key.** In the sandbox, create a **restricted key** (`rk_test_…`) with one permission, Checkout Sessions: write. Put it in Vercel → Settings → Environment Variables as `STRIPE_SECRET_KEY`, for **Preview only** (untick Production and Development), marked Sensitive. Never `NEXT_PUBLIC_`.
3. **Webhook.** In the sandbox, open Webhooks and add an endpoint (Stripe also calls it an event destination):
   - URL: `https://kivfaatufbhorvvjhjul.supabase.co/functions/v1/stripe-webhook`
   - Events: `checkout.session.completed` and `checkout.session.async_payment_succeeded`, nothing else.
   - Copy its **signing secret** (`whsec_…`) into Supabase → Edge Functions → Secrets as `STRIPE_WEBHOOK_SECRET`.
4. **Payment methods.** In Stripe's payment method settings, leave on only cards (and the wallets that use them). In a new sandbox, WeChat Pay and Link are on: turn both off. Convenience-store payment and bank transfer arrive days later, and the pages promise card or invoice only.
5. **Redeploy a preview** (Vercel → Deployments → the newest Preview → Redeploy), so it reads the key, and open it from Vercel. The live site still shows no card button.
6. **Test** with smoke test 2.10: card `4242 4242 4242 4242`, any future date, any CVC. A preview uses the **live database**, so sign in as a teacher test account and make two new classes: the first takes the semester's free plan, the second has none and shows the card button.
7. **Clean up**, in the SQL editor (a class with a paid plan can't be deleted in the app). Look first:
   ```sql
   select p.stripe_session_id, p.outcome, p.paid_at, c.name
   from private.payments p left join public.classes c on c.id = p.class_id
   where p.stripe_session_id like 'cs_test_%';
   ```
   Only if every class listed is a test class, take off its test plan and the test payments:
   ```sql
   delete from public.class_plans
   where kind = 'paid'
     and class_id in (select class_id from private.payments where stripe_session_id like 'cs_test_%');
   delete from private.payments where stripe_session_id like 'cs_test_%';
   ```
   Then delete both test classes in the app (class settings).

### Live (real money)

Only once the public pages are merged with the seller's name, the terms are reviewed, and Vercel is on a paid plan (Hobby is non-commercial).

- **Your name on `/legal`.** Set `SELLER_NAME` in `lib/legal.ts` to your real name as the 特定商取引法 requires (an individual's name can't be left out; address and phone stay "disclosed on request"), in a PR. Until it is set, a **live** key shows no card button: the app refuses real money while `/legal` says ［準備中］..
- **Stripe's public details** (Settings → Business → Public details): the statement descriptor (e.g. `STUDY PODS`), the support email `contact@study-pods.org`, and the website `https://www.study-pods.org` with its terms (`/terms`), privacy (`/privacy`) and 特商法 (`/legal`) pages. Stripe Japan reviews the 特商法 page before live payouts.

8. **Activate the account.** Fill in the business details, identity and bank account Stripe asks for; for a sole proprietor this is the author. The 特定商取引法 page (`/legal`) must match them.
9. **Receipts.** Settings → Customer emails → turn on "Successful payments", so every payer gets a receipt from Stripe.
10. **Live key and webhook.** Repeat steps 2–4 in live mode, with two differences: the live key (`rk_live_…`) goes in Vercel for **Production only**, and the live webhook's signing secret **replaces** the test one in Supabase (it holds one at a time, so test payments stop being recorded).
11. **Redeploy Production** and make one real payment yourself, then refund it in Stripe.

### Invoices

Invoices need none of this: the Plan card's 「請求書での支払いを依頼する」 works today. Make the 見積書, 請求書, 納品書 and 領収書 with `docs/invoices/invoice.html` (how: `docs/invoices/README.md`), and add the `invoice` plan by SQL once the transfer arrives (see the header of `0057_class_plans.sql`).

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
- **The card button is missing.** `STRIPE_SECRET_KEY` is unset or not in the `sk_`/`rk_` format, the deployment predates it, it is a test key on the live site (refused on purpose), or it is a live key and `SELLER_NAME` in `lib/legal.ts` is still empty.
