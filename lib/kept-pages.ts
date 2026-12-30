// The tabs' pages are loaded ahead and kept by the browser for a few minutes
// (<Link prefetch> in components/app-nav.tsx), so a tab opens at once. A page
// that was kept longer than this is shown first and then loaded again, quietly.
export const FRESH_MS = 30_000

const KEPT = /^\/(nudges|settings|classes(\/[0-9a-f-]{36}(\/project)?)?)?$/

export function isKeptPage(path: string): boolean {
  return KEPT.test(path)
}

// When each page may have been loaded, at the earliest. The browser doesn't
// say whether it showed a kept page, so this errs on the side of loading once
// too often.
export function createKeptPages() {
  let since = new Map<string, number>()
  let readyFrom: number | null = null
  return {
    // Opened the page at `path`: true if it has to be loaded again.
    opened(path: string, now: number): boolean {
      // The other tabs start loading with the first page.
      readyFrom ??= now
      if (!isKeptPage(path)) return false
      const loaded = since.get(path) ?? readyFrom
      if (now - loaded <= FRESH_MS) {
        since.set(path, loaded)
        return false
      }
      // Loading again throws every kept page away, and the tabs load anew.
      since = new Map([[path, now]])
      readyFrom = now
      return true
    },
  }
}
