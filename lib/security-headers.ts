// The security headers every page and file is sent with (next.config.ts).
// HSTS is not here: Vercel already sends it.

import { BOT_CHECK_ORIGIN } from './bot-check'

type Header = { key: string; value: string }
// `botCheck`: the login page's check is set up, so its script and frame are allowed.
type SecurityEnv = { supabaseUrl?: string; dev?: boolean; botCheck?: boolean }

// The full Content-Security-Policy. Sent as Report-Only: the browser only
// writes what it would have blocked to its console. Enforce it only after the
// Google Picker has been used under it on the live site (docs/smoke-test.md).
export function contentSecurityPolicy(env: SecurityEnv): string {
  const botCheck = env.botCheck ? [BOT_CHECK_ORIGIN] : []
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    // Next puts each page's data in inline scripts. Allowing exactly those
    // needs a nonce per request (proxy.ts), a step for when this is enforced.
    // React's development build uses eval; the production one doesn't.
    'script-src': ["'self'", "'unsafe-inline'", ...(env.dev ? ["'unsafe-eval'"] : []), 'https://apis.google.com', ...botCheck],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:'],
    'font-src': ["'self'"],
    // Login and live presence go from the browser straight to Supabase.
    'connect-src': ["'self'", ...supabaseSources(env.supabaseUrl)],
    // The Google Picker (components/google-picker.ts) and the bot check.
    'frame-src': ['https://docs.google.com', ...botCheck],
    'worker-src': ["'self'"],
    'manifest-src': ["'self'"],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    // The card payment button is a form, and its answer leads to Stripe.
    'form-action': ["'self'", 'https://checkout.stripe.com'],
    'frame-ancestors': ["'none'"],
  }
  return Object.entries(directives)
    .map(([name, sources]) => [name, ...sources].join(' '))
    .join('; ')
}

// https for requests, wss for Realtime: a CSP treats them as two addresses.
function supabaseSources(url: string | undefined): string[] {
  if (!url || !URL.canParse(url)) return []
  const { origin } = new URL(url)
  return [origin, origin.replace(/^http/, 'ws')]
}

export function securityHeaders(env: SecurityEnv): Header[] {
  return [
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    // No other site may show the app inside a frame and trick someone into
    // clicking in it. X-Frame-Options says the same to older browsers.
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
    // Other sites learn our address but never the path, which can hold a class
    // or team code. Not stricter: a Google API key limited to our website needs
    // the address, or the Picker stops working.
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    // Nothing here uses these. Copying (clipboard) and sharing are used, so
    // they are not listed.
    { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
    { key: 'Content-Security-Policy-Report-Only', value: contentSecurityPolicy(env) },
  ]
}
