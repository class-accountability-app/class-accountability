import { createHash } from 'node:crypto'
import { CLASS_PLAN_PRICE_YEN } from '@/lib/class-plan'
import { sellerReady } from '@/lib/legal'

// Stripe Checkout for one class plan (0058). The Next.js server only creates
// the session; the payment is recorded by the stripe-webhook Edge Function.
// No SDK: one form-encoded POST to Stripe's API.

export const STRIPE_CHECKOUT_URL = 'https://api.stripe.com/v1/checkout/sessions'

// The card button shows only once the author has put the key in Vercel.
// Server-only: STRIPE_SECRET_KEY is never a NEXT_PUBLIC_ variable. The live site
// refuses a test key: Stripe's test cards are public, so anyone could "pay"
// with one and get a real plan. A live key works only once the 特定商取引法 page
// names the seller (SELLER_NAME in lib/legal.ts), so real money is never taken
// before it does.
export function cardPaymentsEnabled(
  env: Record<string, string | undefined> = process.env,
  seller: string | null | undefined = undefined
): boolean {
  const mode = /^(?:sk|rk)_(test|live)_\w+$/.exec(env.STRIPE_SECRET_KEY ?? '')?.[1]
  if (!mode) return false
  return mode === 'live' ? sellerReady(seller) : !isLiveSite(env)
}

// Vercel's own label, or the public https address, which is set only in
// Production (lib/app-origin.ts). Either one is enough.
function isLiveSite(env: Record<string, string | undefined>): boolean {
  return env.VERCEL_ENV === 'production' || (env.NEXT_PUBLIC_APP_URL ?? '').trim().toLowerCase().startsWith('https://')
}

export type CheckoutInput = {
  origin: string
  classId: string
  termStart: string
  // What Stripe's page and receipt call it, e.g. 「Study Pods クラスプラン：統計 201（2026年10月〜2027年3月）」.
  productName: string
  locale: 'ja' | 'en'
  // The refund rule in the payer's language, shown above Stripe's pay button
  // (messages classPlan.checkoutNote). Up to Stripe's 1,200 characters.
  note: string
}

// The form fields of the Checkout Session. JPY has no decimals: 3000 is ¥3,000.
// No email or name is sent: Stripe's page asks the payer itself.
export function checkoutParams(input: CheckoutInput): URLSearchParams {
  const classPath = `/classes/${encodeURIComponent(input.classId)}`
  const p = new URLSearchParams()
  p.set('mode', 'payment')
  p.set('submit_type', 'pay')
  p.set('locale', input.locale)
  p.set('line_items[0][quantity]', '1')
  p.set('line_items[0][price_data][currency]', 'jpy')
  p.set('line_items[0][price_data][unit_amount]', String(CLASS_PLAN_PRICE_YEN))
  p.set('line_items[0][price_data][product_data][name]', input.productName.slice(0, 250))
  p.set('client_reference_id', input.classId)
  p.set('metadata[class_id]', input.classId)
  p.set('metadata[term_start]', input.termStart)
  p.set('payment_intent_data[metadata][class_id]', input.classId)
  p.set('payment_intent_data[metadata][term_start]', input.termStart)
  p.set('custom_text[submit][message]', input.note.slice(0, 1200))
  p.set('success_url', `${input.origin}${classPath}?paid=1`)
  p.set('cancel_url', `${input.origin}${classPath}`)
  return p
}

// The same request from the same teacher gets the same session back: a double
// tap or a second tab opens no second page. The key covers everything that is
// sent, because Stripe refuses a key it has seen with other parameters (the
// teacher switched the language, or renamed the class, and tried again).
export function checkoutIdempotencyKey(organizerId: string, params: URLSearchParams): string {
  return `class-plan:${organizerId}:${createHash('sha256').update(params.toString()).digest('hex')}`
}

// The Checkout page's URL from Stripe's answer, only if it is Stripe's own.
export function checkoutUrlFrom(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null
  const url = (body as { url?: unknown }).url
  if (typeof url !== 'string') return null
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' && parsed.hostname === 'checkout.stripe.com' ? url : null
  } catch {
    return null
  }
}
