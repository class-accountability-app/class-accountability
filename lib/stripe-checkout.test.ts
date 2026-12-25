import { describe, expect, it } from 'vitest'
import { cardPaymentsEnabled, checkoutIdempotencyKey, checkoutParams, checkoutUrlFrom } from './stripe-checkout'
import { sellerReady } from './legal'

const input = {
  origin: 'https://www.study-pods.org',
  classId: '00000000-0000-4000-8000-00000058c1a2',
  termStart: '2026-10-01',
  productName: 'Study Pods クラスプラン：統計 201',
  locale: 'ja' as const,
  note: '学生が参加する前なら全額返金します。',
}

describe('cardPaymentsEnabled', () => {
  it('is on only with a Stripe secret or restricted key', () => {
    expect(cardPaymentsEnabled({})).toBe(false)
    expect(cardPaymentsEnabled({ STRIPE_SECRET_KEY: '' })).toBe(false)
    expect(cardPaymentsEnabled({ STRIPE_SECRET_KEY: 'pk_test_abc' })).toBe(false)
    expect(cardPaymentsEnabled({ STRIPE_SECRET_KEY: 'sk_test_abc123' })).toBe(true)
    expect(cardPaymentsEnabled({ STRIPE_SECRET_KEY: 'rk_live_abc123' }, 'Taro Yamada')).toBe(true)
  })

  it('takes a live key only once the seller is named on /legal', () => {
    expect(cardPaymentsEnabled({ STRIPE_SECRET_KEY: 'sk_test_abc123' }, null)).toBe(true)
    expect(cardPaymentsEnabled({ STRIPE_SECRET_KEY: 'sk_live_abc123' }, null)).toBe(false)
    expect(cardPaymentsEnabled({ STRIPE_SECRET_KEY: 'sk_live_abc123' }, '  ')).toBe(false)
    expect(cardPaymentsEnabled({ STRIPE_SECRET_KEY: 'sk_live_abc123' }, '山田 太郎')).toBe(true)
  })

  it('reads SELLER_NAME by default, which stays empty until the author fills it in', () => {
    expect(cardPaymentsEnabled({ STRIPE_SECRET_KEY: 'sk_live_abc123' })).toBe(sellerReady())
  })

  it('refuses a test key on the live site, by either sign of it', () => {
    for (const site of [{ VERCEL_ENV: 'production' }, { NEXT_PUBLIC_APP_URL: 'https://www.study-pods.org' }]) {
      expect(cardPaymentsEnabled({ ...site, STRIPE_SECRET_KEY: 'sk_test_abc123' })).toBe(false)
      expect(cardPaymentsEnabled({ ...site, STRIPE_SECRET_KEY: 'rk_test_abc123' })).toBe(false)
      expect(cardPaymentsEnabled({ ...site, STRIPE_SECRET_KEY: 'rk_live_abc123' }, '山田 太郎')).toBe(true)
      expect(cardPaymentsEnabled({ ...site, STRIPE_SECRET_KEY: 'rk_live_abc123' }, null)).toBe(false)
    }
  })

  it('takes a test key on a preview and on a local server', () => {
    expect(cardPaymentsEnabled({ VERCEL_ENV: 'preview', STRIPE_SECRET_KEY: 'rk_test_abc123' })).toBe(true)
    expect(cardPaymentsEnabled({ NEXT_PUBLIC_APP_URL: 'http://localhost:3000', STRIPE_SECRET_KEY: 'rk_test_abc123' })).toBe(true)
  })
})

describe('checkoutParams', () => {
  const p = checkoutParams(input)

  it('charges ¥3,000 once, in yen', () => {
    expect(p.get('mode')).toBe('payment')
    expect(p.get('line_items[0][quantity]')).toBe('1')
    expect(p.get('line_items[0][price_data][currency]')).toBe('jpy')
    expect(p.get('line_items[0][price_data][unit_amount]')).toBe('3000')
    expect(p.get('line_items[0][price_data][product_data][name]')).toBe(input.productName)
  })

  it('shows the refund rule above the pay button', () => {
    expect(p.get('custom_text[submit][message]')).toBe(input.note)
    expect(checkoutParams({ ...input, note: 'x'.repeat(1500) }).get('custom_text[submit][message]')).toHaveLength(1200)
  })

  it('carries the class and term the webhook needs', () => {
    expect(p.get('metadata[class_id]')).toBe(input.classId)
    expect(p.get('metadata[term_start]')).toBe('2026-10-01')
    expect(p.get('client_reference_id')).toBe(input.classId)
  })

  it('comes back to the class page', () => {
    expect(p.get('success_url')).toBe(`https://www.study-pods.org/classes/${input.classId}?paid=1`)
    expect(p.get('cancel_url')).toBe(`https://www.study-pods.org/classes/${input.classId}`)
  })

  it('sends no email or name', () => {
    const keys = [...p.keys()].join(' ')
    expect(keys).not.toMatch(/email|customer|name\]\[/)
  })
})

describe('checkoutIdempotencyKey', () => {
  const key = (change: Partial<typeof input> | { locale: 'en' } = {}, teacher = 'u') =>
    checkoutIdempotencyKey(teacher, checkoutParams({ ...input, ...change }))

  it('is the same for a double tap', () => {
    expect(key()).toBe(key())
    expect(key().length).toBeLessThanOrEqual(255)
  })

  it('changes with anything sent to Stripe, which refuses a reused key otherwise', () => {
    const others = [
      key({ locale: 'en' }),
      key({ productName: 'Study Pods クラスプラン：統計 202' }),
      key({ origin: 'https://preview.example' }),
      key({ termStart: '2027-04-01' }),
      key({}, 'someone-else'),
    ]
    expect(new Set([key(), ...others]).size).toBe(6)
  })
})

describe('checkoutUrlFrom', () => {
  it('accepts only Stripe Checkout over https', () => {
    expect(checkoutUrlFrom({ url: 'https://checkout.stripe.com/c/pay/cs_test_a1' })).toBe(
      'https://checkout.stripe.com/c/pay/cs_test_a1'
    )
    expect(checkoutUrlFrom({ url: 'https://evil.example/c/pay' })).toBeNull()
    expect(checkoutUrlFrom({ url: 'http://checkout.stripe.com/c' })).toBeNull()
    expect(checkoutUrlFrom({})).toBeNull()
    expect(checkoutUrlFrom(null)).toBeNull()
  })
})
