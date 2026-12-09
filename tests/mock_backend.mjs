
// Local stand-in for the Apps Script web app that runs the REAL apps_script/Code.gs (or an older copy: CODE=...) on an in-memory sheet.
// Models: one script lock (requests are served one at a time, SERVICE_MS each; waiting longer than LOCK_WAIT_MS fails with the lock error),
// Google's limit of 30 simultaneous executions, random dropped requests (FAIL_RATE) and lost replies (LOST_REPLY_RATE).
import fs from 'node:fs'; import vm from 'node:vm'; import http from 'node:http';
const PORT = +(process.env.PORT || 4295), SERVICE_MS = +(process.env.SERVICE_MS || 250), FAIL_RATE = +(process.env.FAIL_RATE || 0), LOST = +(process.env.LOST_REPLY_RATE || 0), MAXC = +(process.env.MAX_CONCURRENT || 30);
const codeFile = process.env.CODE || new URL('../apps_script/Code.gs', import.meta.url).pathname;
const code = fs.readFileSync(codeFile, 'utf8'); const LOCK_WAIT_MS = +(process.env.LOCK_WAIT_MS || (/LOCK_WAIT_MS = (\d+)/.exec(code)?.[1] ?? 10000));
const store = { rows: [], cache: {}, lockHeld: false };
function range(r, c, nr, nc) { return { getValues: () => { const o = []; for (let i = 0; i < nr; i++) o.push(Array.from({ length: nc }, (_, j) => (store.rows[r - 1 + i] || [])[c - 1 + j] ?? '')); return o; },
  setValues: (v) => { v.forEach((row, i) => { store.rows[r - 1 + i] = store.rows[r - 1 + i] || []; row.forEach((x, j) => (store.rows[r - 1 + i][c - 1 + j] = x)); }); return range(r, c, nr, nc); } }; }
const sh = { getLastRow: () => store.rows.length, appendRow: (a) => store.rows.push(a.slice()), setFrozenRows() {}, getRange: (r, c, nr = 1, nc = 1) => range(r, c, nr, nc), getDataRange: () => ({ getValues: () => store.rows.map((r) => r.slice()) }) };
const ctx = { console, Date, JSON, Math, Number, String, Object, Array, isFinite,
  SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: () => sh, insertSheet: () => sh, getSheets: () => [] }) },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  CacheService: { getScriptCache: () => ({ get: (k) => store.cache[k] ?? null, put: (k, v) => { store.cache[k] = v; }, remove: (k) => { delete store.cache[k]; } }) },
  ContentService: { createTextOutput: (t) => ({ t, setMimeType() { return this; } }), MimeType: { JSON: 'json' } } };
vm.createContext(ctx); vm.runInContext(code, ctx);
let busyUntil = 0, inflight = 0; const stats = { posts: 0, gets: 0, lockFail: 0, overload: 0, dropped: 0, lostReply: 0 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'); let body = ''; for await (const c of req) body += c;
  const send = (obj, status = 200) => { res.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); res.end(typeof obj === 'string' ? obj : JSON.stringify(obj)); };
  if (u.pathname === '/_stats') return send({ stats, rows: store.rows.length - 1 });
  if (u.pathname === '/_rows') return send(store.rows);
  if (u.pathname === '/_reset') { store.rows = []; store.cache = {}; return send({ ok: true }); }
  if (inflight >= MAXC) { stats.overload++; return send('<html>Service invoked too many times in a short time</html>', 429); }
  inflight++;
  try {
    if (Math.random() < FAIL_RATE) { stats.dropped++; await sleep(300); return req.socket.destroy(); }
    if (req.method === 'POST') {
      stats.posts++;
      const now = Date.now(), start = Math.max(now, busyUntil);
      if (start - now > LOCK_WAIT_MS) { stats.lockFail++; await sleep(LOCK_WAIT_MS); return send({ ok: false, error: 'Exception: Could not obtain lock after ' + LOCK_WAIT_MS + 'ms' }); }
      busyUntil = start + SERVICE_MS; await sleep(start - now);
      const out = ctx.doPost({ postData: { contents: body } }); await sleep(SERVICE_MS);
      if (Math.random() < LOST) { stats.lostReply++; return req.socket.destroy(); }
      return send(out.t);
    }
    stats.gets++; await sleep(SERVICE_MS);
    const q = Object.fromEntries(u.searchParams);
    if (q.action === 'questions') return send({ ok: true, tabs: {} });
    return send(ctx.doGet({ parameter: q }).t);
  } finally { inflight--; }
}).listen(PORT, '127.0.0.1', () => console.log('mock backend on', PORT, codeFile.split('/').pop(), 'lock wait', LOCK_WAIT_MS));
