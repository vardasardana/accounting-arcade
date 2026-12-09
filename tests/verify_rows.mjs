
import fs from 'node:fs';
const exp = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')); const rows = await (await fetch('http://127.0.0.1:' + process.argv[3] + '/_rows')).json();
const hdr = rows[0], body = rows.slice(1), ix = (h) => hdr.indexOf(h);
const byRun = {}; body.forEach((r) => (byRun[r[ix('run_id')]] ||= []).push(r));
let bad = 0, missing = 0, dup = 0;
for (const e of exp.res) {
  const rs = byRun[e.run_id]; if (!rs) { missing++; continue; }
  if (rs.length > 1) dup++;
  const best = rs.slice().sort((a, b) => b[ix('total')] - a[ix('total')])[0];
  const ok = best[ix('stars')] === e.stars && best[ix('total')] === e.total && best[ix('name')] === e.name.replace(/\s+/g, ' ');
  const lv = hdr.includes('l1_stars') ? [1,2,3,4,5,6].every((n, i) => best[ix('l' + n + '_stars')] === e.l[i]) : null;
  if (!ok || lv === false) { bad++; if (bad < 4) console.log('MISMATCH', e.run_id, e.stars, e.total, e.l, best); }
}
console.log('expected', exp.res.length, 'rows in sheet', body.length, 'runs with a row', Object.keys(byRun).length, 'missing', missing, 'runs with >1 row', dup, 'wrong values', bad);
