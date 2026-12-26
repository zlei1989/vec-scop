import { chromium } from 'playwright-core'
import path from 'node:path'

const url = process.argv[2] ?? 'http://127.0.0.1:5173/'
const out = process.argv[3] ?? path.resolve(process.cwd(), '.impeccable', 'review', 'shot.png')
const width = Number(process.argv[4] ?? 1440)
const height = Number(process.argv[5] ?? 900)
const wait = Number(process.argv[6] ?? 1800)
const reduced = process.argv[7] === 'reduce'

const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
})
const context = await browser.newContext({
  viewport: { width, height },
  deviceScaleFactor: 1,
  hasTouch: width <= 430,
  reducedMotion: reduced ? 'reduce' : 'no-preference',
})
const page = await context.newPage()
const errors = []
page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()) })
page.on('pageerror', (err) => errors.push(String(err)))
await page.goto(url, { waitUntil: 'networkidle' })
await page.waitForSelector('.scene-title, .cover-title, .boot-error', { timeout: 15000 })
await page.waitForTimeout(wait)
await page.screenshot({ path: out, fullPage: false })
console.log(JSON.stringify({ url, out, width, height, errors }, null, 2))
await browser.close()
