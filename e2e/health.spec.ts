import { expect, test } from './helpers'

test('the health check answers without a login', async ({ request }) => {
  const res = await request.get('/api/health', { maxRedirects: 0 })
  expect(res.status()).toBe(200)
  expect(await res.json()).toEqual({ status: 'ok', checks: { database: 'ok' } })
})
