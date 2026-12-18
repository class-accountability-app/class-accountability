import { describe, expect, it } from 'vitest'
import { parseStripeSignature, verifyStripeSignature } from './stripe-signature'

// Computed with Node's crypto (independent of the WebCrypto code under test),
// the way Stripe documents it: HMAC-SHA256("<t>.<raw body>", whole whsec_ secret):
//   crypto.createHmac('sha256', SECRET).update(T + '.' + BODY).digest('hex')
const SECRET = 'whsec_test_secret'
const T = '1790000000'
const BODY = '{"id":"evt_test","type":"checkout.session.completed"}'
const V1 = '744d4e7d51343b6d92555b468edb776cf46b9a862c09564dd426853740d20551'
const AT = 1790000000 * 1000
const OTHER = '0'.repeat(64)

describe('parseStripeSignature', () => {
  it('reads t and every v1, ignoring other schemes', () => {
    expect(parseStripeSignature(`t=${T},v1=${V1},v0=abc,v1=${OTHER}`)).toEqual({
      timestamp: T,
      signatures: [V1, OTHER],
    })
  })

  it('gives nothing for a missing or broken header', () => {
    expect(parseStripeSignature(null)).toEqual({ timestamp: null, signatures: [] })
    expect(parseStripeSignature('garbage')).toEqual({ timestamp: null, signatures: [] })
  })
})

describe('verifyStripeSignature', () => {
  it('accepts a correct signature', async () => {
    expect(await verifyStripeSignature(SECRET, `t=${T},v1=${V1}`, BODY, AT)).toBe(true)
  })

  it('accepts when any v1 matches (secret being rolled)', async () => {
    expect(await verifyStripeSignature(SECRET, `t=${T},v1=${OTHER},v1=${V1}`, BODY, AT)).toBe(true)
  })

  it('refuses a changed body, the wrong secret or no secret', async () => {
    expect(await verifyStripeSignature(SECRET, `t=${T},v1=${V1}`, BODY + ' ', AT)).toBe(false)
    expect(await verifyStripeSignature('whsec_other', `t=${T},v1=${V1}`, BODY, AT)).toBe(false)
    expect(await verifyStripeSignature('', `t=${T},v1=${V1}`, BODY, AT)).toBe(false)
  })

  it('refuses an old timestamp (replay) and a missing header', async () => {
    expect(await verifyStripeSignature(SECRET, `t=${T},v1=${V1}`, BODY, AT + 301_000)).toBe(false)
    expect(await verifyStripeSignature(SECRET, null, BODY, AT)).toBe(false)
    expect(await verifyStripeSignature(SECRET, `v1=${V1}`, BODY, AT)).toBe(false)
  })
})
