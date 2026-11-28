// Screens that name each level's company (title, level intros, shop bubble) + Sheet check. Reads the REAL Sheet questions (GET) but blocks every POST, so no scores are sent.
import { chromium } from 'playwright-core';
const URL = process.env.URL || 'http://localhost:4173/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
const errs = [];
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', (e) => errs.push('pageerror ' + e.message));
await p.route(/script\.google\.com\/macros\/s\//, (r) => (r.request().method() === 'POST' ? r.abort() : r.continue()));
await p.goto(URL);
await p.waitForFunction(() => window.__AA && document.querySelector('#ui .play'), null, { timeout: 40000 });
console.log('SOURCE', JSON.stringify(await p.evaluate(() => ({ kind: window.__AA.S.qsource.kind, note: window.__AA.S.qsource.note, report: window.__AA.S.report.length }))));
await p.waitForTimeout(600); await p.screenshot({ path: 'shots/70_title_no_single_company.png' });
await p.click('#ui .play'); await p.fill('#ui #nm', 'TEST BOT'); await p.click('#ui .go'); await p.waitForSelector('#ui .how-card'); await p.click('#ui .skip');
await p.waitForSelector('#ui .intro .start');
const names = ['', 'copperleaf', 'brightwave', 'pedalcraft', 'threadline', 'skyroute', 'medivale'];
for (let n = 1; n <= 6; n++) {
  if (n > 1) { await p.evaluate((n) => { const sc = window.__AA.game.scene.getScenes(true); sc.forEach((s) => s.scene.start('L' + n)); }, n); await p.waitForSelector('#ui .intro .start'); }
  await p.waitForTimeout(900);
  const txt = await p.evaluate(() => document.querySelector('#ui .intro').innerText.replace(/\s+/g, ' '));
  console.log('L' + n, txt.slice(0, 260));
  await p.screenshot({ path: `shots/7${n}_level${n}_intro_${names[n]}.png` });
  await p.click('#ui .intro .start'); await p.waitForTimeout(n === 4 ? 6000 : 2500);
  await p.screenshot({ path: `shots/7${n}b_level${n}_play_${names[n]}.png` });
}
await p.evaluate(() => { const sc = window.__AA.game.scene.getScenes(true); sc.forEach((s) => s.scene.start('Shop')); }); await p.waitForTimeout(1200);
await p.screenshot({ path: 'shots/77_shop_next_company.png' });
console.log('ERRORS', JSON.stringify(errs));
await b.close();
