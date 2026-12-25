import { expect, test } from './helpers'

test('the health check answers without a login', async ({ request }) => {
  const res = await request.get('/api/health', { maxRedirects: 0 })
  // The throwaway database never runs a scheduled job, and the page says so.
  expect(res.status()).toBe(503)
  expect(await res.json()).toEqual({
    status: 'failing',
    checks: { database: 'ok', jobs: 'failing', functions: 'ok', google: 'ok', push: 'ok' },
  })
})
