// ＋記録 without a connection (feature batch 3). When the phone is offline,
// the entry waits in this browser's IndexedDB and is sent when the connection
// comes back or the app is opened again (components/offline-log-sync.tsx).
// Each entry keeps the client id made when the form opened, so sending it
// twice saves it once (0022's unique (user_id, client_id), as in 0014).
// The server stamps the time it arrives, not the time it was typed.
// Sign-out, /login and account deletion clear the queue, like the editor's
// drafts (lib/local-draft.ts); another student's entries are dropped. An entry
// the server refuses for good, or that waited more than 7 days, stays here,
// marked, until the student has read that it wasn't sent.

import type { ErrorKey } from './errors'

export type QueuedLog = {
  clientId: string
  userId: string
  classId: string
  taskId: string
  // The task's title, for the notice below. Entries from before it have none.
  title?: string
  amount: string
  note: string
  queuedAt: number
  // Set once the server refused it for good, or it got too old: never sent again.
  refused?: RefusedReason
}

export type RefusedReason = 'notMine' | 'finished' | 'invalid' | 'tooOld'

export const QUEUE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

// Which entries to send now, which to tell the student about (`expired` ones
// first need marking as too old), and which to throw away.
export function sortQueue(
  all: QueuedLog[],
  userId: string,
  now: number
): { send: QueuedLog[]; refused: QueuedLog[]; expired: QueuedLog[]; drop: QueuedLog[] } {
  const send: QueuedLog[] = []
  const refused: QueuedLog[] = []
  const expired: QueuedLog[] = []
  const drop: QueuedLog[] = []
  for (const entry of all) {
    if (entry.userId !== userId) drop.push(entry)
    else if (entry.refused) refused.push(entry)
    else if (now - entry.queuedAt > QUEUE_MAX_AGE_MS) expired.push(entry)
    else send.push(entry)
  }
  send.sort((a, b) => a.queuedAt - b.queuedAt)
  refused.sort((a, b) => a.queuedAt - b.queuedAt)
  return { send, refused, expired, drop }
}

// The refusals that no later try can change. Any other error may pass (a short
// database problem, or one we don't know), so the entry stays.
// Each has the reason the student reads.
const REFUSED_FOR_GOOD: ReadonlyMap<ErrorKey, RefusedReason> = new Map<ErrorKey, RefusedReason>([
  ['notOwnTask', 'notMine'],
  ['taskNotFound', 'notMine'],
  ['projectFinished', 'finished'],
  ['logAmountInvalid', 'invalid'],
  ['tooLong', 'invalid'],
])

// These would meet every other entry too: the rest waits for the next time.
const STOPS_ALL: ReadonlySet<ErrorKey> = new Set<ErrorKey>(['signedOut', 'progressDailyLimit', 'rateLimited'])

// What to do with an entry once the server answered: 'remove' it (saved),
// mark it as refused for good with the reason, 'keep' it and go on with the
// next, or 'stop' for now.
export function afterSending(error: ErrorKey | null): 'remove' | 'keep' | 'stop' | { refused: RefusedReason } {
  if (error === null) return 'remove'
  const refused = REFUSED_FOR_GOOD.get(error)
  if (refused) return { refused }
  return STOPS_ALL.has(error) ? 'stop' : 'keep'
}

// The browser knows it has no connection: queue without trying.
export function isOffline(nav: { onLine: boolean } | undefined): boolean {
  return nav !== undefined && nav.onLine === false
}

// ── IndexedDB (browser only) ────────────────────────────────────────────────

const DB_NAME = 'study-pods-offline'
const STORE = 'logs'

function available(): boolean {
  return typeof indexedDB !== 'undefined'
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'clientId' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('blocked'))
  })
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const request = run(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(request.result)
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

// Set by sign-out and account deletion, so nothing is queued again on a page
// that is going away.
let sealed = false

export async function queueLog(entry: QueuedLog): Promise<boolean> {
  if (!available() || sealed) return false
  try {
    await withStore('readwrite', (s) => s.put(entry))
    window.dispatchEvent(new Event('offline-log-queued'))
    return true
  } catch {
    return false
  }
}

// Keeps an entry that will never be sent, so the student can be told.
export async function markRefused(entry: QueuedLog, refused: RefusedReason): Promise<void> {
  if (!available() || sealed) return
  try {
    await withStore('readwrite', (s) => s.put({ ...entry, refused }))
  } catch {
    // Still in the queue as it was: refused again, and marked, the next time.
  }
}

export async function readQueue(): Promise<QueuedLog[]> {
  if (!available()) return []
  try {
    return (await withStore('readonly', (s) => s.getAll())) as QueuedLog[]
  } catch {
    return []
  }
}

export async function removeQueued(clientId: string): Promise<void> {
  if (!available()) return
  try {
    await withStore('readwrite', (s) => s.delete(clientId))
  } catch {
    // Sent again next time; the client id keeps it to one entry.
  }
}

// Anything that could still be sent (sign-out asks first).
export async function hasQueuedLogs(): Promise<boolean> {
  return (await readQueue()).some((entry) => !entry.refused)
}

export async function clearQueue({ seal = false }: { seal?: boolean } = {}): Promise<void> {
  if (seal) sealed = true
  if (!available()) return
  try {
    await withStore('readwrite', (s) => s.clear())
  } catch {
    // The browser refused storage, so nothing was kept.
  }
}
