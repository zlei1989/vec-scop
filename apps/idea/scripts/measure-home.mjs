import { chromium } from 'playwright-core'
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true })
for (const vp of [{width:1440,height:900},{width:390,height:844}]) {
  const ctx = await browser.newContext({ viewport: vp, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' })
  await page.waitForSelector('.home')
  await page.waitForTimeout(300)
  const data = await page.evaluate(() => {
    const r = (sel) => { const e=document.querySelector(sel); if(!e) return null; const b=e.getBoundingClientRect(); return {x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.width),h:Math.round(b.height)} }
    return { home:r('.home'), title:r('.cover-title'), tools:r('.home-tools'), tool:r('.home-tool'), tool2:r('.home-tool:nth-child(2)'), nav:r('.home-nav'), toolsStyle:getComputedStyle(document.querySelector('.home-tools')).gap, toolHeight:getComputedStyle(document.querySelector('.home-tool')).minHeight, topbar:!!document.querySelector('.topbar'), footer:!!document.querySelector('.site-footer') }
  })
  console.log(JSON.stringify({vp, data}, null, 2))
  await ctx.close()
}
await browser.close()
