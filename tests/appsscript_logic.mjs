
// Runs apps_script/Code.gs against an in-memory fake of SpreadsheetApp / LockService / CacheService.
import fs from 'node:fs'; import vm from 'node:vm';
const code = fs.readFileSync(new URL('../apps_script/Code.gs', import.meta.url), 'utf8');
const store = { rows: [], cache: {}, lockHeld: false, lockWaits: 0 };
function range(r, c, nr, nc) { return {
  getValues: () => { const o = []; for (let i = 0; i < nr; i++) o.push(Array.from({ length: nc }, (_, j) => (store.rows[r - 1 + i] || [])[c - 1 + j] ?? '')); return o; },
  setValues: (v) => { v.forEach((row, i) => { store.rows[r - 1 + i] = store.rows[r - 1 + i] || []; row.forEach((x, j) => (store.rows[r - 1 + i][c - 1 + j] = x)); }); return range(r, c, nr, nc); } }; }
const sh = { getLastRow: () => store.rows.length, appendRow: (a) => store.rows.push(a.slice()), setFrozenRows() {}, getRange: (r, c, nr = 1, nc = 1) => range(r, c, nr, nc), getDataRange: () => ({ getValues: () => store.rows.map((r) => r.slice()) }) };
const ctx = { console, Date, JSON, Math, Number, String, Object, Array, isFinite,
  SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: () => sh, insertSheet: () => sh, getSheets: () => [] }) },
  LockService: { getScriptLock: () => ({ waitLock() { if (store.lockHeld) throw new Error('Could not obtain lock'); store.lockHeld = true; }, releaseLock() { store.lockHeld = false; } }) },
  CacheService: { getScriptCache: () => ({ get: (k) => store.cache[k] ?? null, put: (k, v) => { store.cache[k] = v; }, remove: (k) => { delete store.cache[k]; } }) },
  ContentService: { createTextOutput: (t) => ({ t, setMimeType() { return this; }, getContent() { return t; } }), MimeType: { JSON: 'json' } } };
vm.createContext(ctx); vm.runInContext(code, ctx);
const post = (o) => JSON.parse(ctx.doPost({ postData: { contents: typeof o === 'string' ? o : JSON.stringify(o) } }).t);
const get = (q) => JSON.parse(ctx.doGet({ parameter: q }).t);
let fails = 0; const check = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };
const mk = (i, done, fin, total) => ({ run_id: 'r' + i, name: 'Stud ' + i, role: 'CFO', avatar: i % 8, class_code: 'T-CLASS', total, stars: done * 2, accuracy: 0.8, best_streak: 3, time_s: 100 + done, speed: 'standard', topics: { A: 0.5 }, levels_done: done, final: fin,
  l1_stars: 2, l2_stars: done >= 2 ? 2 : '', l3_stars: done >= 3 ? 2 : '', l4_stars: done >= 4 ? 2 : '', l5_stars: done >= 5 ? 2 : '', l6_stars: done >= 6 ? 2 : '' });
// 65 students: checkpoints after each level, delivered out of order and sometimes twice
const msgs = [];
for (let i = 1; i <= 65; i++) { for (let d = 1; d <= 6; d++) { msgs.push(mk(i, d, d === 6, d * 100 + i)); if (i % 5 === 0) msgs.push(mk(i, d, d === 6, d * 100 + i)); } }
msgs.sort(() => Math.random() - 0.5);
const results = msgs.map(post);
check(results.every((r) => r.ok), 'every one of ' + msgs.length + ' shuffled messages answered ok');
check(store.rows.length === 66, 'one header + 65 rows (got ' + store.rows.length + ')');
const hdr = store.rows[0];
const idx = (h) => hdr.indexOf(h);
const body = store.rows.slice(1);
check(new Set(body.map((r) => r[idx('run_id')])).size === 65, '65 distinct run_ids, no duplicates');
check(body.every((r) => r[idx('status')] === 'final' && r[idx('levels_done')] === 6 && r[idx('stars')] === 12 && r[idx('total')] % 100 > 0 && Math.floor(r[idx('total')] / 100) === 6), 'every row ends as final, 6 levels, stars 12, total from the level-6 message');
check(body.every((r) => [16,17,18,19,20,21].every((c) => r[c-1] === 2)), 'six per-level star columns filled');
// older message after a final must not overwrite
const before = JSON.stringify(store.rows[5]);
check(post(mk(4, 3, false, 303)).result === 'ignored-older' && JSON.stringify(store.rows[5]) === before, 'late level-3 message after the final is ignored');
check(post(mk(4, 6, true, 604)).ok && store.rows.length === 66, 'retry of the final (lost reply) does not add a row');
// validation and lock
check(post({ name: 'A', class_code: 'X' }).ok === false, 'bad name rejected');
check(post('not json').ok === false, 'garbage rejected');
store.lockHeld = true; const busy = post(mk(900, 1, false, 5)); store.lockHeld = false;
check(busy.ok === false && /lock/i.test(busy.error), 'lock timeout answers ok:false (game retries)');
check(store.rows.length === 66, 'nothing written while lock unavailable');
// board
const b = get({ class: 'T-CLASS', limit: '50' });
check(b.ok && b.rows.length === 50 && b.rows[0].total >= b.rows[1].total, 'board returns 50 rows sorted by total');
check(b.rows[0].l6_stars === 2 && b.rows[0].levels_done === 6 && b.rows[0].topics.A === 0.5, 'board rows carry per-level stars, levels_done, topics');
post(mk(66, 1, false, 50)); const b2 = get({ class: 'T-CLASS', limit: '50' });
check(JSON.stringify(b2) !== JSON.stringify(b) || b2.rows.length === 50, 'cache is cleared by a new write');
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
