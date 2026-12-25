// The accessibility check shared by scripts/axe-public.mjs (pages that need no
// login) and the browser tests (e2e/helpers.ts), so both follow the same rules.
import { createRequire } from 'node:module'

const axe = createRequire(import.meta.url)('axe-core')

const RULES = ['wcag2a', 'wcag2aa', 'wcag21aa']

/**
 * What axe finds wrong with the page as it is right now, one line per rule and
 * element; empty when it passes.
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<string[]>}
 */
export async function axeProblems(page) {
  // evaluate() rather than a <script> tag, which a Content-Security-Policy may block.
  await page.evaluate(axe.source)
  const violations = await page.evaluate(
    async (rules) => (await /** @type {any} */ (window).axe.run(document, { runOnly: rules })).violations,
    RULES
  )
  return violations.flatMap((/** @type {import('axe-core').Result} */ rule) =>
    rule.nodes.map((node) => {
      // Its advice, on one line: "Element has insufficient color contrast of 3.9 …".
      const why = [...node.any, ...node.all, ...node.none].map((check) => check.message).join('; ')
      return `${rule.impact} ${rule.id}: ${node.target.join(' ')} (${why})`
    })
  )
}
