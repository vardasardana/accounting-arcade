
// Level 6 end -> Results: the final result must be sent exactly once, and the Results screen must show the saved status.
import { chromium } from 'playwright-core';
import { routeMocks, ID_A } from './mockroute.mjs';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage(); const errs = [];
p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await routeMocks(p);
await p.goto('http://localhost:4173/?i=' + ID_A + '&section=ONCE');
await p.waitForFunction(() => window.__AA && document.querySelector('#ui .play'), null, { timeout: 30000 });
await p.evaluate(() => { const AA = window.__AA, S = AA.S; S.player = { name: 'Once S', role: 'CFO', avatar: 2 };
  const lv = {}; for (let n = 1; n <= 6; n++) lv[n] = { n, stars: n % 3 + 1, acc: 0.8, wrongs: [], correct: 4, attempted: 5 };
  S.run = { mode: 'class', wallet: 0, total: 900, levels: lv, log: [], inventory: {}, bestStreak: 5, start: Date.now() - 400000, end: null, speed: 'standard', run_id: 'once1' };
  AA.game.scene.getScenes(true)[0].scene.start('LevelEnd', { n: 6, failed: false, stars: 1, acc: 0.8, correct: 4, attempted: 5, best: 3, coins: 100, bonus: 20, wrongs: [], tip: 't', extra: {}, fastest: 1000 }); });
await p.waitForSelector('#ui .next'); await p.waitForTimeout(500); await p.click('#ui .next');
await p.waitForFunction(() => /Saved to the class leaderboard/.test(document.querySelector('.shared-status')?.textContent || ''), null, { timeout: 60000 });
await p.waitForTimeout(1500);
const rows = await (await fetch('http://127.0.0.1:4290/_rows')).json();
console.log('rows in sheet:', rows.length - 1, JSON.stringify(rows.slice(1).map((r) => [r[2], r[5], r[6], r[13], r[14], r[15], r[16], r[17], r[18], r[19], r[20]])));
console.log('POSTs:', (await (await fetch('http://127.0.0.1:4290/_stats')).json()).stats.posts, 'ERRORS', errs.length ? errs : 'none');
await b.close();
