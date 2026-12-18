// Checks that a webhook came from Stripe (0058's stripe-webhook). Stripe's
// Stripe-Signature header is "t=<unix seconds>,v1=<hex>[,v1=<hex>…]" (several
// v1 while a secret is being rolled), each v1 the HMAC-SHA256 of
// "<t>.<raw body>" with the endpoint's signing secret (whsec_…, used whole as
// the key). That is the same scheme as 0018's signature, so this reuses
// verifySignature: the 5-minute window and the constant-time compare.
import { verifySignature } from './signature.ts'

export function parseStripeSignature(header: string | null): { timestamp: string | null; signatures: string[] } {
  if (!header) return { timestamp: null, signatures: [] }
  let timestamp: string | null = null
  const signatures: string[] = []
  for (const part of header.split(',')) {
    const eq = part.indexOf('=')
    if (eq < 0) continue
    const key = part.slice(0, eq).trim()
    const value = part.slice(eq + 1).trim()
    if (key === 't' && timestamp === null) timestamp = value
    else if (key === 'v1' && signatures.length < 5) signatures.push(value)
  }
  return { timestamp, signatures }
}

export async function verifyStripeSignature(
  secret: string,
  header: string | null,
  body: string,
  nowMs: number = Date.now()
): Promise<boolean> {
  const { timestamp, signatures } = parseStripeSignature(header)
  for (const signature of signatures) {
    if (await verifySignature(secret, timestamp, signature, body, nowMs)) return true
  }
  return false
}
