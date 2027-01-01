import { loginHasEnded } from '@/lib/login-ended'
import { createClient } from '@/lib/supabase/client'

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

// The fields somebody typed into, told by an `input` event (kept-pages.tsx).
// A field that came filled in isn't among them.
const typedInto = new Set<EventTarget>()

export function noteTyping(event: Pick<Event, 'target'>): void {
  if (event.target) typedInto.add(event.target)
}

// Something typed is still on the page, also when the cursor has left it.
export function holdsTypedText(): boolean {
  for (const field of typedInto) if (!(field as Element).isConnected) typedInto.delete(field)
  return [...typedInto].some((field) => isTyping(field as Element))
}

// The login can also have ended without this page knowing: in another tab, or
// because the browser cleared its cookies.
async function isLoggedIn(): Promise<boolean> {
  const { data } = await createClient().auth.getUser()
  return data.user !== null
}

// `navigator.onLine` is also true on a train without a signal. A small static
// file, asked for with HEAD so that the service worker leaves it alone.
export async function refreshIfReachable(refresh: () => void): Promise<void> {
  if (loginHasEnded()) return
  try {
    const answer = await fetch('/offline.html', { method: 'HEAD', cache: 'no-store' })
    if (!answer.ok) return
    // Without a login the page would be left for /login, which clears this
    // device for the next person. Right when nothing was typed; otherwise the
    // page stays, and asks for the login when something is sent (2027-01-01).
    if (holdsTypedText() && !(await isLoggedIn())) return
    refresh()
  } catch {
    // The page on the screen is better than none.
  }
}
