
// Simulates N students finishing at about the same time, using the game's REAL submission code (src/core/leaderboard.js).
// Usage: URL=<web app url> CLASS=<class code> N=65 SPREAD_S=10 node tests/sim_clients.mjs   (parent)  — each student runs as its own process.
import { spawn } from 'node:child_process'; import fs from 'node:fs';
const N = +(process.env.N || 65), URL_ = process.env.URL, CLASS = process.env.CLASS || 'SIM-CLASS', SPREAD = +(process.env.SPREAD_S || 10), TAG = process.env.TAG || ('s' + Date.now().toString(36));
if (process.argv[2] === 'worker') {
  const id = +process.argv[3];
  const mem = new Map(); globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  globalThis.window = { addEventListener() {}, matchMedia: () => ({ matches: false }) };
  const { S } = await import('../src/core/state.js'); const L = await import('../src/core/leaderboard.js');
  S.config = { LEADERBOARD_URL: URL_, class_code: CLASS, student_id_enabled: false };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(Math.random() * SPREAD * 1000);
  const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const run = { run_id: TAG + 'x' + id, total: 0, levels: {}, log: [], bestStreak: 0, start: Date.now(), end: null, speed: 'standard', mode: 'class' };
  const player = { name: 'Sim ' + String(id).padStart(2, '0'), role: 'CFO', avatar: id % 8 };
  let phases = []; L.onSubmitStatus((s) => { if (!phases.length || phases[phases.length - 1] !== s.phase) phases.push(s.phase); });
  for (let n = 1; n <= 6; n++) {
    await sleep(rnd(200, 1500) * (process.env.SLOW ? 4 : 1));
    run.levels[n] = { n, stars: rnd(0, 3) }; run.total += rnd(150, 400); run.bestStreak = rnd(2, 15);
    for (let k = 0; k < 4; k++) run.log.push({ ok: Math.random() < 0.8, topic: 'T' + n, subtopic: 's', counted: true });
    if (n === 6) run.end = Date.now();
    L.queueScore(L.buildEntry(run, player, n === 6));
  }
  const t0 = Date.now(); let ok = false;
  while (Date.now() - t0 < +(process.env.WAIT_S || 240) * 1000) { await sleep(500); if (L.outbox().length === 0 && phases.includes('saved')) { ok = true; break; } }
  const sm = Object.values(run.levels).reduce((a, l) => a + l.stars, 0);
  console.log(JSON.stringify({ id, run_id: run.run_id, name: player.name, stars: sm, total: run.total, l: Object.values(run.levels).map((l) => l.stars), saved: ok, phases: phases.join('>'), pending: L.outbox().length, secs: Math.round((Date.now() - t0) / 1000) }));
  process.exit(0);
}
const t0 = Date.now(); const procs = [];
for (let i = 1; i <= N; i++) procs.push(new Promise((res) => { let out = ''; const c = spawn('node', [new globalThis.URL(import.meta.url).pathname, 'worker', String(i)], { env: { ...process.env, TAG }, cwd: process.cwd() }); c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (out += 'ERR ' + d)); c.on('close', () => res(out.trim().split('\n').pop())); }));
const lines = await Promise.all(procs); const res = lines.map((l) => { try { return JSON.parse(l); } catch { return { raw: l }; } });
fs.writeFileSync(process.env.OUT || '/tmp/sim_expected.json', JSON.stringify({ tag: TAG, class: CLASS, res }, null, 1));
const saved = res.filter((r) => r.saved).length, retried = res.filter((r) => /retry|failed/.test(r.phases || '')).length;
console.log('students', N, 'saved', saved, 'not saved', N - saved, 'needed retries', retried, 'wall secs', Math.round((Date.now() - t0) / 1000));
console.log('unsaved:', res.filter((r) => !r.saved).slice(0, 5));
