import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true })

// 1. Library scatter keyboard/touch access.
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  await page.goto('http://127.0.0.1:5173/#/library/lib-umap', { waitUntil: 'networkidle' })
  await page.waitForSelector('.scatter-hit')
  const count = await page.locator('.scatter-hit').count()
  assert.ok(count > 100, `hits: ${count}`)
  const group = await page.locator('.scatter').first().getAttribute('role')
  assert.equal(group, 'group')
  const first = page.locator('.scatter-hit').first()
  assert.equal(await first.getAttribute('role'), 'button')
  assert.equal(await first.getAttribute('tabindex'), '0')
  assert.ok((await first.getAttribute('aria-label')).length > 4)
  assert.ok((await page.locator('.scatter-hover').innerText()).includes('点一个点'))
  await first.focus()
  const label1 = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))
  const read1 = await page.locator('.scatter-hover').innerText()
  assert.ok(label1 && label1.length > 4)
  assert.ok(read1.length > 4)
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(80)
  const label2 = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))
  const read2 = await page.locator('.scatter-hover').innerText()
  assert.notEqual(label2, label1)
  assert.notEqual(read2, read1)
  console.log('scatter accessibility: PASS', { count, label1: label1.slice(0, 30), label2: label2.slice(0, 30) })
  await ctx.close()
}

// 2. UMAP journey: grid -> source dot -> target dot + stamp; reduced final.
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  await page.goto('http://127.0.0.1:5173/#/main/umap', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.scene-title')
  const states = []
  for (const [ms, label] of [[300, 'early'], [900, 'mid'], [700, 'late'], [600, 'end']]) {
    await page.waitForTimeout(ms)
    states.push(await page.evaluate((label) => {
      const dot = document.querySelector('.umap-flight-dot')
      const stamp = document.querySelector('.umap-stamp')
      const vector = document.querySelector('.umap-vector')
      return {
        label,
        dot: Boolean(dot),
        dotRect: dot ? (() => { const r = dot.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y) } })() : null,
        stamp: stamp?.textContent?.trim() ?? null,
        vector: Boolean(vector),
        card: document.querySelector('.event-card-label')?.textContent?.trim() ?? null,
      }
    }, label))
  }
  const last = states[states.length - 1]
  assert.ok(last.dot, 'dot landed')
  assert.ok(last.stamp, 'stamp present')
  assert.equal(last.vector, false, 'grid gone')
  assert.equal(last.card, last.stamp)
  console.log('umap journey: PASS', JSON.stringify(states))
  await ctx.close()
}
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  await page.goto('http://127.0.0.1:5173/#/main/umap', { waitUntil: 'networkidle' })
  await page.waitForSelector('.umap-stamp')
  const state = await page.evaluate(() => ({
    vector: Boolean(document.querySelector('.umap-vector')),
    stamp: document.querySelector('.umap-stamp')?.textContent?.trim(),
  }))
  assert.equal(state.vector, false)
  assert.ok(state.stamp)
  console.log('umap reduced end state: PASS', state)
  await ctx.close()
}

// 3. Mobile coarse pointer: directory entry text remains, keycap chrome hidden.
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' })
  await page.waitForSelector('.cover-title')
  const hints = await page.locator('.topbar-hints .key-hint').allInnerTexts()
  const kbdDisplay = await page.locator('.topbar-hints .key-hint kbd').first().evaluate((el) => getComputedStyle(el).display)
  assert.ok(hints.some((t) => t.includes('目录')))
  assert.equal(kbdDisplay, 'none')
  console.log('mobile coarse topbar: PASS', hints)
  await ctx.close()
}
await browser.close()
