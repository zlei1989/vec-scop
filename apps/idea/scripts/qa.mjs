import { chromium } from 'playwright-core'
import fs from 'node:fs'
import path from 'node:path'

const routes = [
  'home','main/overview','main/raw','main/dedupe','main/shape','main/evidence','main/tree',
  'main/actions','main/speech','main/embed','main/umap','main/match','main/sequence',
  'main/gates','main/climb','main/result',
  'library/lib-intro','library/lib-extract','library/lib-embed','library/lib-umap','library/lib-density',
  'library/lib-clusters','library/lib-name','library/lib-store',
  'standard/assessment-overview','standard/standard-l1','standard/standard-l2','standard/standard-l3',
  'standard/standard-l4','standard/standard-l5','standard/standard-appendix',
]
const viewports = [
  { name: '1440x900', width: 1440, height: 900 },
  { name: '1280x800', width: 1280, height: 800 },
  { name: '1024x768', width: 1024, height: 768 },
  { name: '390x844', width: 390, height: 844 },
]
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true })
const report = []
for (const vp of viewports) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  for (const route of routes) {
    const errors = []
    const onConsole = (msg) => { if (msg.type() === 'error') errors.push(msg.text()) }
    const onPageError = (err) => errors.push(String(err))
    page.on('console', onConsole)
    page.on('pageerror', onPageError)
    await page.goto(
      route === 'home' ? 'http://127.0.0.1:5173/' : `http://127.0.0.1:5173/#/${route}`,
      { waitUntil: 'networkidle' },
    )
    await page.waitForSelector('.scene-title, .cover-title, .boot-error', { timeout: 15000 })
    await page.waitForTimeout(650)
    const data = await page.evaluate(() => {
      const stage = document.querySelector('.stage')
      const scene = document.querySelector('.scene')
      const sceneMount = document.querySelector('.scene-mount')
      const footnote = document.querySelector('.scene-footnote')
      const title = document.querySelector('.scene-title, .cover-title')
      const sr = scene?.getBoundingClientRect()
      const str = stage?.getBoundingClientRect()
      const fr = footnote?.getBoundingClientRect()
      const heading = title?.getBoundingClientRect()
      const overflowX = (document.documentElement.scrollWidth > window.innerWidth + 1) || (document.body.scrollWidth > window.innerWidth + 1)
      const visibleFootnote = fr && str ? fr.top < str.bottom - 2 && fr.bottom <= str.bottom + 2 : null
      const contentBottom = sr ? sr.bottom : null
      return {
        placeholder: document.querySelectorAll('.placeholder-block').length,
        error: document.querySelectorAll('.scene-error').length,
        title: title?.textContent?.slice(0, 60),
        stage: stage ? { scrollHeight: stage.scrollHeight, clientHeight: stage.clientHeight, scrollTop: stage.scrollTop } : null,
        sceneHeight: sr?.height,
        stageBottom: str?.bottom,
        contentBottom,
        sceneMountHeight: sceneMount?.getBoundingClientRect().height,
        footnoteVisible: visibleFootnote,
        overflowX,
        topbar: document.querySelector('.topbar')?.getBoundingClientRect().height,
        footer: document.querySelector('.footer')?.getBoundingClientRect().height,
        headingTop: heading?.top,
      }
    })
    report.push({ viewport: vp.name, route, errors, ...data })
    page.off('console', onConsole)
    page.off('pageerror', onPageError)
  }
  await ctx.close()
}
await browser.close()
fs.writeFileSync(path.resolve(process.cwd(), '.impeccable', 'qa.json'), JSON.stringify(report, null, 2))
for (const vp of viewports) {
  const rows = report.filter((r) => r.viewport === vp.name)
  console.log(`\n== ${vp.name} ==`)
  for (const r of rows) {
    const over = r.stage ? r.stage.scrollHeight - r.stage.clientHeight : 0
    const flags = []
    if (r.placeholder) flags.push('PLACEHOLDER')
    if (r.error) flags.push('ERROR')
    if (r.errors?.length) flags.push('CONSOLE:' + r.errors[0].slice(0, 80))
    if (r.overflowX) flags.push('HOVERFLOW')
    if (over > 2) flags.push(`STAGE+${over}`)
    if (r.footnoteVisible === false) flags.push('FOOTNOTE-HIDDEN')
    console.log(`${r.route.padEnd(24)} ${flags.join(' ') || 'ok'}`)
  }
}
