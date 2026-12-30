// The check for bots on the login page (Cloudflare Turnstile). Asking for a
// login code sends an email and makes an account, so a script could use up the
// day's emails for everybody. Supabase refuses a request without a valid token
// once the check is turned on there (docs/auth-email/README.md, section 6).
//
// Off until NEXT_PUBLIC_TURNSTILE_SITE_KEY is set: nothing is loaded then.
// When no token can be had (an ad blocker, an outage) the request goes out
// without one and Supabase decides, so this code alone never locks anyone out.

export const BOT_CHECK_ORIGIN = 'https://challenges.cloudflare.com'
const SCRIPT = `${BOT_CHECK_ORIGIN}/turnstile/v0/api.js?render=explicit`

type Options = {
  sitekey: string
  language: string
  size: 'flexible' | 'compact'
  theme: 'light'
  appearance: 'interaction-only'
  action: string
  retry: 'never'
  callback: (token: string) => void
  'error-callback': () => boolean
  'timeout-callback': () => void
  'unsupported-callback': () => void
  'before-interactive-callback': () => void
}
export type Turnstile = {
  render: (box: HTMLElement, options: Options) => string | null | undefined
  remove: (id: string) => void
}

declare global {
  interface Window {
    turnstile?: Turnstile
  }
}

export const botCheckKey = (): string => process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? ''

let loading: Promise<Turnstile> | null = null

// Loads Cloudflare's script once. Called early (when the email field is
// touched), so the check is usually ready when the button is pressed.
export function loadBotCheck(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement('script')
    const fail = () => {
      loading = null
      script.remove()
      reject(new Error('bot check'))
    }
    script.src = SCRIPT
    script.async = true
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : fail())
    script.onerror = fail
    document.head.appendChild(script)
  })
  return loading
}

// How long a check may take that asks the person nothing. Once it shows a
// checkbox, the person takes the time they need (Turnstile has its own limit).
export const QUIET_CHECK_MS = 15_000

// One token, or undefined. A token works once and only for a few minutes, so
// each request gets a widget of its own, removed afterwards. The widget stays
// invisible unless Cloudflare wants a tap; `onAsk` says when that is.
export function askForToken(
  turnstile: Turnstile,
  box: HTMLElement,
  { sitekey, language, onAsk }: { sitekey: string; language: string; onAsk: () => void }
): Promise<string | undefined> {
  return new Promise((resolve) => {
    let widget: string | null | undefined
    let over = false
    const finish = (token?: string) => {
      if (over) return
      over = true
      clearTimeout(timer)
      // Not inside Turnstile's own callback: it is still using the widget.
      setTimeout(() => {
        if (widget) turnstile.remove(widget)
      })
      resolve(token)
    }
    const timer = setTimeout(finish, QUIET_CHECK_MS)
    try {
      widget = turnstile.render(box, {
        sitekey,
        language,
        // The flexible one needs 300px, more than the smallest phones have.
        size: box.clientWidth >= 300 ? 'flexible' : 'compact',
        theme: 'light',
        appearance: 'interaction-only',
        action: 'login',
        retry: 'never',
        callback: finish,
        'error-callback': () => {
          finish()
          return true
        },
        'timeout-callback': () => finish(),
        'unsupported-callback': () => finish(),
        'before-interactive-callback': () => {
          clearTimeout(timer)
          if (!over) onAsk()
        },
      })
      if (!widget) finish()
    } catch {
      finish()
    }
  })
}
