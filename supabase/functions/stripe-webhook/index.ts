// stripe-webhook: records a class plan paid by card (0058).
//
// Stripe calls this when a Checkout Session made by the app is paid. Deployed
// with verify_jwt = false: Stripe's own signature (Stripe-Signature, checked
// with STRIPE_WEBHOOK_SECRET in _shared/stripe-signature.ts) is the
// authentication, and anything unsigned gets a 400.
//
// Counted events: checkout.session.completed with payment_status 'paid', and
// checkout.session.async_payment_succeeded. For those it calls
// record_class_payment() (service_role only) with the session's metadata
// (class_id, term_start), amount and currency. Every other event, and every
// outcome of the call including 'duplicate', answers 200 so Stripe stops
// sending it; only a database error answers 500 so Stripe retries.
//
// It logs only the event type, the outcome and error codes: never an email,
// a name or anything else Stripe sends about the payer.
//
// Secrets: STRIPE_WEBHOOK_SECRET (an Edge Function secret). The admin key is
// the one Supabase gives every Edge Function.
import { createClient } from 'npm:@supabase/supabase-js@2.110.2'
import { verifyStripeSignature } from '../_shared/stripe-signature.ts'

const MAX_BODY_BYTES = 64 * 1024
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const YMD = /^\d{4}-\d{2}-\d{2}$/
const COUNTED = new Set(['checkout.session.completed', 'checkout.session.async_payment_succeeded'])

const env = (name: string) => Deno.env.get(name) ?? ''

function adminKey(): string {
  const keys = env('SUPABASE_SECRET_KEYS')
  if (keys) return JSON.parse(keys).default ?? ''
  return env('SUPABASE_SERVICE_ROLE_KEY')
}

type CheckoutSession = {
  id?: unknown
  payment_intent?: unknown
  payment_status?: unknown
  amount_total?: unknown
  currency?: unknown
  metadata?: { class_id?: unknown; term_start?: unknown } | null
}

const ok = () => new Response(null, { status: 200 })

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 })

  const raw = await req.text()
  if (raw.length > MAX_BODY_BYTES) return new Response(null, { status: 413 })

  const secret = env('STRIPE_WEBHOOK_SECRET')
  if (!secret) {
    console.error('[stripe-webhook] STRIPE_WEBHOOK_SECRET missing')
    return new Response(null, { status: 500 })
  }
  if (!(await verifyStripeSignature(secret, req.headers.get('stripe-signature'), raw))) {
    return new Response(null, { status: 400 })
  }

  let event: { type?: unknown; data?: { object?: CheckoutSession } }
  try {
    event = JSON.parse(raw)
  } catch {
    return new Response(null, { status: 400 })
  }
  const type = typeof event.type === 'string' ? event.type : ''
  if (!COUNTED.has(type)) return ok()

  const session = event.data?.object ?? {}
  // A card payment is paid at completion; a delayed method arrives as
  // async_payment_succeeded, when it is paid too.
  if (type === 'checkout.session.completed' && session.payment_status !== 'paid') return ok()

  const classId = session.metadata?.class_id
  const termStart = session.metadata?.term_start
  if (
    typeof session.id !== 'string' ||
    typeof classId !== 'string' || !UUID.test(classId) ||
    typeof termStart !== 'string' || !YMD.test(termStart) ||
    typeof session.amount_total !== 'number' ||
    typeof session.currency !== 'string'
  ) {
    // Not a session the app made (or one without our metadata): nothing to do.
    console.error(`[stripe-webhook] ${type} without class metadata`)
    return ok()
  }

  const db = createClient(env('SUPABASE_URL'), adminKey(), { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await db.rpc('record_class_payment', {
    p_session_id: session.id,
    p_payment_intent: typeof session.payment_intent === 'string' ? session.payment_intent : null,
    p_class: classId,
    p_term_start: termStart,
    p_amount: session.amount_total,
    p_currency: session.currency,
  })
  if (error) {
    console.error(`[stripe-webhook] record failed code=${error.code ?? 'none'}`)
    return new Response(null, { status: 500 })
  }
  console.log(`[stripe-webhook] ${type} outcome=${String(data)}`)
  return ok()
})
