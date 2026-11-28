// Level intro panels: does each fit inside the 1280x720 stage (and phone landscape 844x390)? Also pause blur and shop bubble fit.
import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
for (const [w, h, mobile] of [[1280, 720, false], [844, 390, true], [667, 375, true]]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.route(/script\.google\.com\/macros\/s\//, (r) => r.abort());
  await p.goto('http://localhost:4173/');
  await p.waitForFunction(() => window.__AA && document.querySelector('#ui .play'), null, { timeout: 30000 });
  await p.evaluate(() => { const S = window.__AA.S; S.player = { name: 'TEST BOT', role: 'CFO', avatar: 3 }; S.run = { mode: 'practice', wallet: 500, total: 0, levels: {}, log: [], inventory: { peek: 1, slow: 0, shield: 0, double: 0, heart: 0 }, bestStreak: 0, speed: 'standard', start: Date.now() }; });
  for (let n = 1; n <= 6; n++) {
    await p.evaluate((n) => window.__AA.game.scene.getScenes(true).forEach((s) => s.scene.start('L' + n)), n);
    await p.waitForSelector('#ui .intro .start'); await p.waitForTimeout(700);
    const r = await p.evaluate(() => { const e = document.querySelector('#ui .intro'); const c = document.querySelector('#game canvas').getBoundingClientRect(); const q = e.getBoundingClientRect(); return { panel: [Math.round(q.top), Math.round(q.bottom)], canvas: [Math.round(c.top), Math.round(c.bottom)], scrollOverflow: e.scrollHeight > e.clientHeight + 2 }; });
    const fits = r.panel[0] >= r.canvas[0] - 1 && r.panel[1] <= r.canvas[1] + 1 && !r.scrollOverflow;
    console.log(`${w}x${h} L${n} intro fits=${fits}`, JSON.stringify(r));
    if (w === 844) await p.screenshot({ path: `shots/8${n}_phone_intro_level${n}.png`, scale: 'css' });
  }
  console.log(`${w}x${h} page errors`, JSON.stringify(errs));
  await p.context().close();
}
await b.close();
