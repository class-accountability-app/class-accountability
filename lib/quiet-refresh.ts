import { loginHasEnded } from '@/lib/login-ended'

// Loading a page again behind the one on the screen, when nobody asked for it
// (coming back to the app, a fresh Google count). If that request fails, Next
// loads the whole page instead, and without a connection that is the offline
// page: what was typed would be gone. So the server is asked first. The same
// when the login has ended: loading again would lead to /login.

const TYPED = 'textarea, input:not([readonly], [type="checkbox"], [type="radio"], [type="hidden"])'

// In the middle of writing something: leave the page alone.
export function isTyping(element: Element | null): boolean {
  return Boolean(element?.matches(TYPED) && (element as HTMLInputElement).value)
}

// `navigator.onLine` is also true on a train without a signal. A small static
// file, asked for with HEAD so that the service worker leaves it alone.
export async function refreshIfReachable(refresh: () => void): Promise<void> {
  if (loginHasEnded()) return
  try {
    const answer = await fetch('/offline.html', { method: 'HEAD', cache: 'no-store' })
    if (answer.ok) refresh()
  } catch {
    // The page on the screen is better than none.
  }
}
