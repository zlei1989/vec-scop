import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const base = 'http://127.0.0.1:5173'
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
const page = await ctx.newPage()
const errors = []
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(String(e)))

const results = []
async function check(name, fn) {
  try {
    await fn()
    results.push({ name, ok: true })
    console.log('PASS', name)
  } catch (e) {
    results.push({ name, ok: false, error: String(e) })
    console.log('FAIL', name, String(e))
  }
}
async function go(route) {
  await page.goto(route === 'home' ? `${base}/` : `${base}/#/${route}`, { waitUntil: 'networkidle' })
  await page.waitForSelector('.scene-title, .cover-title', { timeout: 15000 })
  await page.waitForTimeout(150)
}
async function waitHash(expected) {
  await page.waitForFunction((h) => window.location.hash === h, expected, { timeout: 5000 })
}

await go('home')
await waitHash('')

await check('home offers three chapters and starts the process', async () => {
  assert.equal(await page.locator('.topbar').count(), 0)
  assert.equal(await page.locator('.site-footer').count(), 0)
  assert.equal(await page.locator('.home-chapter').count(), 3)
  assert.deepEqual(
    await page.locator('.home-chapter .home-chapter-title').allInnerTexts(),
    ['评估过程', '评估标准', '标签库构建'],
  )
  assert.equal(await page.locator('.home-tool').count(), 2)
  await page.locator('.home-tool', { hasText: '目录' }).click()
  await page.waitForSelector('.directory-overlay')
  await page.keyboard.press('Escape')
  await page.locator('.directory-overlay').waitFor({ state: 'detached' })
  await page.locator('.cover-start').click()
  await waitHash('#/main/overview')
  await page.waitForSelector('.topbar')
  assert.equal(await page.locator('.flow-switch-btn', { hasText: '首页' }).count(), 1)
  assert.ok((await page.locator('.page-count').innerText()).replace(/\s+/g, ' ').includes('01 / 15'))
  await page.locator('.flow-switch-btn', { hasText: '首页' }).click()
  await waitHash('')
  assert.equal(await page.locator('.topbar').count(), 0)
  await page.locator('.cover-start').click()
  await waitHash('#/main/overview')
})

await check('keyboard right advances to raw', async () => {
  await page.keyboard.press('ArrowRight')
  await waitHash('#/main/raw')
})

await check('directory overlay opens with M and blocks arrow navigation', async () => {
  await page.keyboard.press('m')
  await page.waitForSelector('.directory-overlay')
  const before = await page.evaluate(() => window.location.hash)
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(200)
  const after = await page.evaluate(() => window.location.hash)
  assert.equal(after, before)
})

await check('directory row navigates and closes', async () => {
  await page.locator('.toc-scene', { hasText: '只读两份' }).first().click()
  await waitHash('#/main/dedupe')
  await page.locator('.directory-overlay').waitFor({ state: 'detached' })
})

await check('flow switch opens the library flow', async () => {
  await page.locator('.flow-switch-btn', { hasText: '标签库构建' }).click()
  await waitHash('#/library/lib-intro')
})

await check('intro HDBSCAN step jumps to density', async () => {
  // The UMAP step description now also mentions HDBSCAN; target the tagged
  // HDBSCAN step by its focus label.
  await page.locator('.lib-step', { hasText: '重点' }).click()
  await waitHash('#/library/lib-density')
})

await check('library switch changes counts and density data', async () => {
  await page.locator('.library-switch-btn', { hasText: '模型输出' }).click()
  await page.waitForFunction(() => document.querySelector('.library-switch-btn.is-active')?.textContent?.includes('模型输出'))
  const bar = await page.locator('.library-bar').innerText()
  assert.ok(bar.includes('78'), bar)
  await page.locator('.library-switch-btn', { hasText: '人类输入' }).click()
  await page.waitForFunction(() => document.querySelector('.library-switch-btn.is-active')?.textContent?.includes('人类输入'))
  const bar2 = await page.locator('.library-bar').innerText()
  assert.ok(bar2.includes('118'), bar2)
})

await check('tool rule rows replace the raw call and label', async () => {
  await go('main/actions')
  await page.locator('.tool-rule-row', { hasText: '写文件' }).click()
  await page.waitForTimeout(150)
  assert.ok((await page.locator('.tool-raw-plate .plate-label').innerText()).includes('apply_patch'))
  assert.equal((await page.locator('.tool-result-label').innerText()).trim(), '写文件')
  await page.locator('.tool-rule-row', { hasText: '执行指令' }).click()
  await page.waitForTimeout(150)
  assert.equal((await page.locator('.tool-result-label').innerText()).trim(), '执行指令')
  await page.locator('.tool-rule-row', { hasText: '后台 / 代理' }).click()
  await page.waitForTimeout(150)
  assert.ok((await page.locator('.tool-raw-plate .plate-label').innerText()).includes('job_output'))
  assert.equal((await page.locator('.tool-result-label').innerText()).trim(), '后台 / 代理')
})

await check('shape tabs switch Chat and Responses', async () => {
  await go('main/shape')
  await page.locator('.shape-tab', { hasText: 'Responses' }).click()
  await page.waitForTimeout(150)
  assert.ok((await page.locator('.shape-code-plate .plate-label').innerText()).includes('Responses'))
  await page.locator('.shape-tab', { hasText: 'Chat Completions' }).click()
  await page.waitForTimeout(150)
  assert.ok((await page.locator('.shape-code-plate .plate-label').innerText()).includes('Chat Completions'))
})

await check('speech selection persists into embedding', async () => {
  await go('main/speech')
  await page.locator('.speech-row', { hasText: '「原文」是哪份数据' }).click()
  await page.keyboard.press('ArrowRight')
  await waitHash('#/main/embed')
  await page.waitForSelector('.event-card-source')
  assert.ok((await page.locator('.event-card-source').innerText()).includes('工具内回答'))
})

await check('umap event rail changes the selected event', async () => {
  await go('main/umap')
  const before = await page.locator('.event-card-source').innerText()
  await page.locator('.event-pip', { hasText: 'A3' }).click()
  await page.waitForTimeout(250)
  const after = await page.locator('.event-card-source').innerText()
  assert.notEqual(after, before)
})

await check('cluster chips reveal members and deselect', async () => {
  await go('library/lib-clusters')
  const chip = page.locator('.lib-cluster-chip', { hasText: '簇 01' })
  await chip.click()
  await page.waitForSelector('.lib-cluster-pick')
  assert.ok((await page.locator('.lib-cluster-pick').innerText()).includes('还没有名字'))
  await chip.click()
  await page.waitForSelector('.lib-cluster-hint')
})

await check('LLM name chips change the detail card', async () => {
  await go('library/lib-name')
  await page.locator('.lib-name-chip', { hasText: '方向转向' }).click()
  await page.waitForTimeout(150)
  assert.equal((await page.locator('.lib-name-card h3').innerText()).trim(), '方向转向')
  await page.locator('.library-switch-btn', { hasText: '模型输出' }).click()
  await page.locator('.lib-name-chip', { hasText: '执行汇报' }).click()
  await page.waitForTimeout(150)
  assert.equal((await page.locator('.lib-name-card h3').innerText()).trim(), '执行汇报')
  await page.locator('.library-switch-btn', { hasText: '人类输入' }).click()
})

await check('store record selection', async () => {
  await go('library/lib-store')
  await page.locator('.lib-catalog-row', { hasText: '验收标准' }).click()
  await page.waitForTimeout(150)
  assert.equal((await page.locator('.lib-record h2').innerText()).trim(), '验收标准')
})

await check('last library step disables next', async () => {
  await go('library/lib-store')
  assert.equal(await page.locator('.nav-btn-next').isDisabled(), true)
})

await check('result CTA opens library and next is disabled', async () => {
  await go('main/result')
  assert.equal(await page.locator('.nav-btn-next').isDisabled(), true)
  await page.locator('.result-action-primary').click()
  await waitHash('#/library/lib-intro')
})

await check('assessment standard entry opens chapter pages', async () => {
  await go('home')
  await page.locator('.home-chapter', { hasText: '评估标准' }).click()
  await waitHash('#/standard/assessment-overview')
  await page.waitForSelector('.standard-page')
  assert.equal(await page.locator('.flow-switch-btn').count(), 4)
  assert.equal((await page.locator('.flow-switch-btn.is-active').innerText()).trim(), '评估标准')
  assert.equal((await page.locator('.scene-title').innerText()).trim(), '评分标准：五级怎么分')
  assert.equal(await page.locator('.standard-levels tbody tr').count(), 5)
  assert.equal(await page.locator('.standard-position').count(), 4)
  assert.ok((await page.locator('.page-count').innerText()).includes('07'))
  assert.equal(await page.locator('a[href$=".pdf"]').count(), 0)
  await page.locator('.nav-btn-next').click()
  await waitHash('#/standard/standard-l1')
  assert.equal((await page.locator('.scene-title').innerText()).trim(), 'L1：AI 辅助程序员')
  assert.equal(await page.locator('.standard-pass').count(), 1)
  assert.equal(await page.locator('.standard-col').count(), 3)
  await go('standard/standard-l5')
  assert.equal((await page.locator('.scene-title').innerText()).trim(), 'L5：AI 自主交付工程师')
  await page.locator('.nav-btn-next').click()
  await waitHash('#/standard/standard-appendix')
  assert.equal(await page.locator('.standard-ref-group').count(), 6)
})

await check('every assessment standard chapter has its own page', async () => {
  const chapters = [
    ['assessment-overview', '评分标准：五级怎么分'],
    ['standard-l1', 'L1：AI 辅助程序员'],
    ['standard-l2', 'L2：对话式 AI 程序员'],
    ['standard-l3', 'L3：工程化 AI 程序员'],
    ['standard-l4', 'L4：AI 并行交付工程师'],
    ['standard-l5', 'L5：AI 自主交付工程师'],
    ['standard-appendix', '附录：参考资料与证据边界'],
  ]
  for (const [id, title] of chapters) {
    await go(`standard/${id}`)
    assert.equal((await page.locator('.scene-title').innerText()).trim(), title)
  }
  assert.ok((await page.locator('.page-count').innerText()).includes('07'))
})

assert.equal(errors.length, 0, errors.join('\n'))
console.log('\nconsole errors:', errors.length)
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} passed`)
if (failed.length) process.exitCode = 1
await browser.close()
