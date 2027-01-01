// A login can end while a page is open: signed out in another tab, the
// browser cleared its cookies, the session was revoked. Whatever is pressed
// next can't be saved, and what was typed must not be lost over it. So the
// page stays, says so, and the person logs in again in a pop-up on top of it
// (components/login-again.tsx).

// The proxy's answer to a server action without a login
// (lib/supabase/middleware.ts). Next.js throws a plain-text answer as an error
// with this message; a redirect to /login would look like a lost connection.
export const SIGNED_OUT = 'signed out'

export function isSignedOut(error: unknown): boolean {
  return error instanceof Error && error.message === SIGNED_OUT
}

// Opens the pop-up, and says when the person is logged in again.
export const ASK_TO_LOG_IN = 'ask-to-log-in'
export const LOGGED_IN_AGAIN = 'logged-in-again'

// While this page knows that its login has ended, nothing loads it again by
// itself (lib/quiet-refresh.ts): that would lead to /login.
let ended = false

export function markLoginEnded(now: boolean): void {
  ended = now
}

export function loginHasEnded(): boolean {
  return ended
}
