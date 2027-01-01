// Aggregates results-*.jsonl: per label, the window medians from each rep and their spread across reps.
import { readFileSync } from 'node:fs';
const rows = process.argv.slice(2).flatMap((f) => readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l)));
const by = new Map();
for (const r of rows) { if (!r.summary) { console.log('ERR', r.label, r.error); continue; } (by.get(r.label) ?? by.set(r.label, []).get(r.label)).push(r); }
const f = (v) => (v === null || v === undefined ? '-' : Number(v).toFixed(2));
const rng = (rs, g) => { const v = rs.map(g).filter((x) => x != null); const lo = Math.min(...v), hi = Math.max(...v); return v.length > 1 ? `${f((lo + hi) / 2)} [${f(lo)}-${f(hi)}]` : f(v[0]); };
console.log('| label | n | fps | frame p95 ms | CPU ms/frame (rAF) | GPU ms/frame | calls (scene/ink) | program switches | re-resolves | tris | geo/tex/prog | heap MB | main busy | first frame ms | load |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const [label, rs] of by) {
  const s = rs[0].summary;
  console.log(`| ${label} | ${rs.length} | ${rng(rs, (r) => r.summary.fps.med)} | ${rng(rs, (r) => r.summary.p95Ms.med)} | ${rng(rs, (r) => r.summary.rafCpuMs.med)} | ${rng(rs, (r) => r.summary.gpuMs?.med)} | ${s.calls} (${s.passes?.scene}/${s.passes?.ink}) | ${rng(rs, (r) => r.summary.switches?.med)} | ${rng(rs, (r) => r.summary.resolves?.med)} | ${s.triangles} | ${s.memory?.geometries}/${s.memory?.textures}/${s.memory?.programs} | ${rng(rs, (r) => r.summary.heapMB)} | ${rng(rs, (r) => r.summary.mainBusy.med)} | ${rng(rs, (r) => r.timing.firstFrameMs)} | ${rng(rs, (r) => r.load1)} |`);
}
