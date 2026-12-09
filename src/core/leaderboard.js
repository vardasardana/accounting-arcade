// Leaderboard: local (localStorage) always; shared Google Sheet via Apps Script when LEADERBOARD_URL is set.
// Submissions go through a persistent outbox: every send is retried with exponential backoff and jitter,
// survives a page reload, and carries a run_id so the Sheet can keep one row per run (no duplicates).
import { S, classCode, summarise } from './state.js';

const KEY = 'aa_leaderboard_v1';
export function localBoard() { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } }
export function clearLocalBoard() { localStorage.removeItem(KEY); }
export function sortBoard(rows) {
  return rows.slice().sort((a, b) => b.total - a.total || b.accuracy - a.accuracy || a.time_s - b.time_s);
}
export function addLocal(entry) {
  const rows = localBoard().filter((r) => r.run_id !== entry.run_id); rows.push(entry);
  try { localStorage.setItem(KEY, JSON.stringify(sortBoard(rows).slice(0, 200))); } catch { /* storage full: ignore */ }
}
export function sharedEnabled() { return !!(S.config && S.config.LEADERBOARD_URL); }

// One entry per run: what the Sheet stores. levels_done and the six per-level star counts let the Sheet show progress.
export function buildEntry(run, player, final) {
  const sm = summarise(run); const p = player || { name: 'Guest', role: 'CFO', avatar: 0 };
  const topics = {}; Object.entries(sm.byTopic).forEach(([t, v]) => (topics[t] = Math.round((v.c / v.n) * 100) / 100));
  const e = {
    run_id: run.run_id, timestamp: new Date().toISOString(), name: p.name, role: p.role, avatar: p.avatar, class_code: classCode(),
    total: run.total, stars: sm.stars, accuracy: Math.round(sm.acc * 1000) / 1000, best_streak: run.bestStreak, time_s: sm.time, speed: run.speed, topics,
    levels_done: Object.keys(run.levels).length, final: !!final,
  };
  for (let n = 1; n <= 6; n++) e['l' + n + '_stars'] = run.levels[n] ? run.levels[n].stars : '';
  if (S.config.student_id_enabled && p.studentId) e.student_id = p.studentId;
  return e;
}

// ---------------- outbox with retries ----------------
const OUT_KEY = 'aa_outbox_v1';
const BACKOFF_S = [0, 2, 4, 8, 15, 25, 40]; // seconds before attempts 1..7 of one flush round; the next round starts after ROUND_PAUSE_S
const ROUND_PAUSE_S = 45;
const TIMEOUT_MS = 25000;
let seq = 0, flushing = false, retryTimer = null;
let serverUpserts = null; // learned from the first reply: the updated Apps Script answers with a result; the first version only says ok
const state = { phase: 'idle', attempt: 0, pending: 0, last: '' };
const listeners = new Set();
export function onSubmitStatus(fn) { listeners.add(fn); fn({ ...state }); return () => listeners.delete(fn); }
function setState(p) { Object.assign(state, p); listeners.forEach((f) => { try { f({ ...state }); } catch { /* ignore */ } }); }
export function outbox() { try { return JSON.parse(localStorage.getItem(OUT_KEY) || '[]'); } catch { return []; } }
function saveBox(a) { try { localStorage.setItem(OUT_KEY, JSON.stringify(a.slice(-60))); } catch { /* ignore */ } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clientEntry = (e) => { const o = {}; Object.keys(e).forEach((k) => { if (k[0] !== '_') o[k] = e[k]; }); return o; };

// Queue (or replace) the latest state of a run, then start sending. Safe to call many times.
export function queueScore(entry) {
  if (!sharedEnabled()) return;
  if (!entry.final && serverUpserts === false) return; // the first-version script would add a new row for every level: send only the final result to it
  const box = outbox().filter((e) => e.run_id !== entry.run_id);
  box.push({ ...entry, _seq: Date.now() * 1000 + (seq++ % 1000) });
  saveBox(box); setState({ pending: box.length });
  flushOutbox();
}

export async function submitShared(entry) { // one attempt, kept for tests and callers that want a plain result
  if (!sharedEnabled()) return { ok: false, reason: 'off' };
  return sendOnce(entry);
}
async function sendOnce(entry) {
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const to = setTimeout(() => ctl && ctl.abort(), TIMEOUT_MS);
  try {
    // text/plain avoids a CORS pre-flight, which Apps Script web apps cannot answer.
    const res = await fetch(S.config.LEADERBOARD_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(clientEntry(entry)), signal: ctl ? ctl.signal : undefined });
    const j = await res.json().catch(() => null);
    if (!j) return { ok: false, reason: 'bad reply (' + res.status + ')' };
    if (j.ok) { serverUpserts = !!j.result; return { ok: true }; }
    return { ok: false, reason: String(j.error || 'rejected'), permanent: /required/i.test(String(j.error || '')) };
  } catch (e) { return { ok: false, reason: e.name === 'AbortError' ? 'timeout' : (e.message || 'network') }; }
  finally { clearTimeout(to); }
}

export async function flushOutbox() {
  if (flushing || !sharedEnabled()) return;
  flushing = true; clearTimeout(retryTimer);
  try {
    let box = outbox();
    while (box.length) {
      const e = box[0]; let done = false, drop = false, sent = e;
      for (let i = 0; i < BACKOFF_S.length && !done && !drop; i++) {
        if (BACKOFF_S[i]) await sleep(BACKOFF_S[i] * 1000 * (0.7 + Math.random() * 0.6)); // jitter, so 65 phones do not retry in step
        else await sleep(Math.random() * 600); // spread the first attempts of a classroom
        setState({ phase: i ? 'retry' : 'sending', attempt: i + 1, pending: outbox().length });
        const cur = outbox().find((x) => x.run_id === e.run_id) || e; // always send the newest state of this run
        sent = cur;
        const r = await sendOnce(cur);
        if (r.ok) done = true; else { setState({ last: r.reason }); if (r.permanent) drop = true; }
      }
      if (!done && !drop) { setState({ phase: 'failed', pending: outbox().length }); retryTimer = setTimeout(flushOutbox, ROUND_PAUSE_S * 1000 * (0.8 + Math.random() * 0.4)); return; }
      // remove this run's entry unless a newer one replaced it while we were sending
      box = outbox().filter((x) => !(x.run_id === e.run_id && x._seq <= sent._seq));
      saveBox(box);
      box = outbox();
    }
    setState({ phase: 'saved', attempt: 0, pending: 0 });
  } finally { flushing = false; }
}
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { if (outbox().length) flushOutbox(); });
  window.addEventListener('pageshow', () => { if (outbox().length) setTimeout(flushOutbox, 1500); });
}
// Called once after the game has loaded: sends anything left over from an earlier session on this device.
export function resumeOutbox() { if (sharedEnabled() && outbox().length) setTimeout(flushOutbox, 2000 + Math.random() * 3000); }

// ---------------- reading the class board ----------------
// Keep the best attempt of each run, then the best of each name (a student may play several times).
export function bestPerName(rows, meId) {
  const byRun = new Map();
  rows.forEach((r) => { const k = r.run_id || (r.name + r.timestamp); const o = byRun.get(k); if (!o || Number(r.total) > Number(o.total)) byRun.set(k, r); });
  const byName = new Map();
  sortBoard([...byRun.values()]).forEach((r) => { const k = String(r.name || '').trim().toLowerCase(); const o = byName.get(k); if (!o) byName.set(k, { ...r, attempts: 1 }); else o.attempts++; });
  const out = [...byName.values()];
  if (meId) out.forEach((r) => { if (r.run_id === meId) r._me = true; });
  return out;
}
export async function fetchShared(code = classCode()) {
  if (!sharedEnabled()) return null;
  const url = S.config.LEADERBOARD_URL + (S.config.LEADERBOARD_URL.includes('?') ? '&' : '?') + 'class=' + encodeURIComponent(code) + '&limit=50';
  for (let i = 0; i < 2; i++) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null; const to = setTimeout(() => ctl && ctl.abort(), 20000);
    try { const res = await fetch(url, { signal: ctl ? ctl.signal : undefined }); const j = await res.json(); if (Array.isArray(j.rows)) return j.rows; }
    catch { /* retry once */ } finally { clearTimeout(to); }
    await sleep(1500 + Math.random() * 1500);
  }
  return null;
}
