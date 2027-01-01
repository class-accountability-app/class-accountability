import { unstable_isUnrecognizedActionError, unstable_rethrow } from 'next/navigation'
import { isSignedOut } from '@/lib/login-ended'

// Sending something to the server from the browser (2027-01-01). A server
// action that never gets an answer (no connection, the login has ended, or this
// page is from before a release that renamed its actions) rejects, and inside a transition that
// replaces the whole page with the error page: the typed text is gone. Around
// the call, it is an ordinary error key instead, and the form shows it:
//
//   const result = await trySend(addTask(classId, projectId, formData))
//   if (result.error) { setError(result.error); return }
//
// lib/try-send.test.ts refuses a call without it.

export type SendError = 'sendFailed' | 'newVersion' | 'signedOut'

export async function trySend<T>(call: Promise<T>): Promise<T | { error: SendError }> {
  try {
    return await call
  } catch (error) {
    // redirect() and notFound() in an action arrive here too: Next's business.
    unstable_rethrow(error)
    if (isSignedOut(error)) return { error: 'signedOut' }
    return { error: isOldPage(error) ? 'newVersion' : 'sendFailed' }
  }
}

// The server doesn't know the action any more: the page was opened before the
// last release. Only reading the page again helps.
export function isOldPage(error: unknown): boolean {
  return unstable_isUnrecognizedActionError(error)
}
