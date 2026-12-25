// Accessibility check (axe-core, WCAG 2.1 AA) of the pages that need no login.
// Start a production build first, then: node scripts/axe-public.mjs [baseUrl]
// Logged-in pages are checked by the author in Chrome DevTools (never with a
// captured session; CLAUDE.md, Working style).
import { createRequire } from 'node:module'

// Playwright is preinstalled on the machine, not a project dependency.
const load = createRequire(import.meta.url)
const { chromium } = load('playwright')
const axe = load('axe-core')

const base = process.argv[2] ?? 'http://localhost:3000'
// Every page a logged-out visitor can reach: the landing page, login (also
// as reached from a class link, which adds the join context), the privacy
// policy, the terms, pricing, /legal, the teacher pages, the offline page and the 404 page.
const PAGES = ['/', '/login', '/join/K7M3Q9TX', '/privacy', '/terms', '/pricing', '/legal', '/teachers', '/teachers/demo', '/offline.html', '/no-such-page']

await (async () => {
  const browser = await chromium.launch()
  let failed = 0
  // Phone and desktop widths: the wide layouts (side menu, columns) differ.
  for (const [locale, width] of [['ja', 390], ['en', 390], ['ja', 1280], ['en', 1280]]) {
    // Reduced motion: the landing page's fade-ins would otherwise be measured mid-way.
    const ctx = await browser.newContext({ locale, reducedMotion: 'reduce', viewport: { width, height: 844 } })
    await ctx.addCookies([{ name: 'locale', value: locale, url: base }])
    const page = await ctx.newPage()
    for (const path of PAGES) {
      await page.goto(base + path, { waitUntil: 'networkidle' })
      await page.addScriptTag({ content: axe.source })
      const violations = await page.evaluate(
        async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations
      )
      for (const v of violations) {
        failed++
        console.log(`${locale} ${width} ${path}: ${v.impact} ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target.join(' ')}`)
      }
      if (violations.length === 0) console.log(`${locale} ${width} ${path}: ok`)
    }
    await ctx.close()
  }
  await browser.close()
  process.exit(failed ? 1 : 0)
})()
