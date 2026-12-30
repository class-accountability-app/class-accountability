// While a page loads, the old page stays on the screen for this long before the
// grey loading page replaces it. Most pages are here sooner, so a tap goes
// straight from one page to the next.
export const HOLD_MS = 500

// React asks again when the wait is over; later than this it is a new visit.
const SAME_VISIT_MS = 1000

let hold: { path: string; until: number; over: Promise<void> } | null = null

// The wait for the page at `path`, or null once it is over. The same promise
// for the whole visit, because React starts the loading page from scratch each
// time it asks. In the browser only: on the server there is no old page.
export function pageHold(path: string, now = Date.now()): Promise<void> | null {
  if (!hold || hold.path !== path || now > hold.until + SAME_VISIT_MS) {
    hold = { path, until: now + HOLD_MS, over: new Promise((done) => setTimeout(done, HOLD_MS)) }
  }
  return now < hold.until ? hold.over : null
}
