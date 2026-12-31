// Makes docs/teacher-one-pager/study-pods-for-teachers.pdf, the one page to
// send to teachers. Needs the internet (the live demo board, the fonts) and
// Chrome:
//   node scripts/make-teacher-pdf.mjs
// The demo board holds made-up data only (lib/demo-class.ts).
import { chromium } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import QRCode from 'qrcode'

const DEMO = 'https://www.study-pods.org/teachers/demo'
const BOARD = `${DEMO}/board`
const dir = new URL('../docs/teacher-one-pager/', import.meta.url)
const file = (name) => fileURLToPath(new URL(name, dir))

const browser = await chromium.launch({ channel: 'chrome' })
try {
  // The board as a teacher sees it on a phone: big enough to read on paper.
  const phone = await browser.newPage({ locale: 'ja-JP', viewport: { width: 420, height: 900 }, deviceScaleFactor: 3 })
  await phone.goto(BOARD, { waitUntil: 'networkidle' })
  const board = phone.locator('main section.rule-card')
  // Cut at a line between two tasks, so no task is half shown.
  const shot = async (name, card, bottom) => {
    const { x, y, width, height } = await card.boundingBox()
    await phone.screenshot({ path: file(name), fullPage: true, clip: { x, y, width, height: bottom ? bottom - y : height } })
  }
  await shot('board-progress.png', board.nth(0))
  const last = await board.nth(1).getByRole('listitem').nth(2).boundingBox()
  await shot('board-tasks.png', board.nth(1), last.y + last.height - 2)

  const qr = await QRCode.toString(DEMO, { type: 'svg', errorCorrectionLevel: 'M', margin: 2, color: { dark: '#1f1f1f', light: '#ffffff' } })
  const source = file('teacher-one-pager.html')
  const page = await browser.newPage({ viewport: { width: 794, height: 1123 } })
  await page.route(pathToFileURL(source).href, async (route) =>
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: (await readFile(source, 'utf8')).replace('<!--QR-->', qr) })
  )
  await page.goto(pathToFileURL(source).href, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)

  // One page, with air between the parts.
  const gap = await page.evaluate(() => {
    const parts = [...document.body.children].filter((el) => el.tagName !== 'SCRIPT').map((el) => el.getBoundingClientRect())
    return Math.min(...parts.slice(1).map((part, i) => part.top - parts[i].bottom))
  })
  if (gap < 14) throw new Error(`Too full: only ${Math.round(gap)}px between two parts`)
  console.log(`${Math.round(gap)}px between the parts`)
  await page.pdf({ path: file('study-pods-for-teachers.pdf'), preferCSSPageSize: true, printBackground: true, tagged: true })
  if (process.argv[2]) await page.screenshot({ path: process.argv[2], scale: 'css' })
} finally {
  await browser.close()
}
