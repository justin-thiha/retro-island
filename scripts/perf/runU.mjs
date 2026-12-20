// Runs a phase of configs, interleaved across reps, appending one JSON line per run to
// verify-evidence/perf/results-<phase>-<backends>.jsonl. Usage: node scripts/perf/runU.mjs <phase> [reps]
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { OUT } from './env.mjs';
const phase = process.argv[2];
const reps = Number(process.argv[3] ?? 2);
const B = { ss: { backend: 'swiftshader', dsf: 1 }, mt: { backend: 'metal', dsf: 2 } };
const BK = (process.env.BK ?? 'ss,mt').split(',');
const W = { windows: 4, seconds: 3, settle: 2500 };
let list = [];
if (phase === 'A') {
  for (const b of BK) {
    for (const at of ['', 'at=summit']) for (const bots of [0, 2, 11]) list.push({ ...B[b], ...W, q: at, bots, label: `${b} ${at || 'spawn'} ${bots + 1}p` });
    list.push({ ...B[b], ...W, q: '', bots: 0, view: 'first', label: `${b} spawn 1p first-person` });
  }
}
if (phase === 'B') {
  const levers = ['', 'dpr=1.5', 'dpr=1', 'dpr=0.75', 'aa=0', 'shadow=0', 'smap=1024', 'smap=512', 'shadowEvery=4', 'ink=0', 'horizon=0', 'sea=0', 'clouds=0', 'scatter=0', 'stations=0', 'remote=0', 'cull=1', 'tags=0', 'smoke=0', 'aim=0',
    'dpr=1&aa=0&shadow=0&ink=0', 'dpr=1&aa=0&shadow=0&ink=0&clouds=0&smoke=0&tags=0&cull=1'];
  for (const b of BK) for (const l of levers) {
    if (b === 'ss' && /dpr=1(\.5)?(&|$)/.test(l) && !l.includes('&')) continue; // at dsf 1 these are no-ops or upscales
    list.push({ ...B[b], ...W, q: `at=summit${l ? '&' + l : ''}`, bots: 2, label: `${b} summit 3p ${l || 'base'}` });
  }
}
if (phase === 'C') {
  for (const b of BK) for (const l of ['', 'cull=1', 'tags=0', 'smoke=0', 'remote=0', 'dpr=1&aa=0&shadow=0&ink=0&clouds=0&smoke=0&tags=0&cull=1'])
    list.push({ ...B[b], ...W, q: `at=summit${l ? '&' + l : ''}`, bots: 11, label: `${b} summit 12p ${l || 'base'}` });
}
if (phase === 'U' || phase === 'V') {
  const levers = phase === 'U' ? ['', 'dpr=1.5', 'dpr=1', 'aa=0', 'shadow=0', 'smap=1024', 'shadowEvery=4', 'ink=0', 'horizon=0', 'sea=0', 'clouds=0', 'scatter=0', 'stations=0', 'remote=0', 'smoke=0', 'tags=0', 'aim=0', 'dpr=1&aa=0&shadow=0&ink=0', 'dpr=1&aa=0&shadow=0&ink=0&clouds=0&smoke=0&tags=0&cull=1'] : ['', 'remote=0', 'smoke=0', 'tags=0', 'cull=1', 'shadow=0', 'ink=0', 'dpr=1&aa=0&shadow=0&ink=0&clouds=0&smoke=0&tags=0&cull=1'];
  for (const l of levers) list.push({ backend: 'metalUncapped', dsf: 2, view: 'first', noclick: true, ...W, q: `at=summit${l ? '&' + l : ''}`, bots: phase === 'U' ? 2 : 11, label: `mtU summit ${phase === 'U' ? 3 : 12}p ${l || 'base'}` });
}
if (phase === 'D') {
  for (const at of ['', 'at=summit']) list.push({ ...B.ss, windows: 1, seconds: 2, settle: 1500, q: `${at}${at ? '&' : ''}count=1`, bots: 2, label: `ss ${at || 'spawn'} 3p count` });
}
mkdirSync(OUT, { recursive: true });
const order = [];
for (let r = 0; r < reps; r++) order.push(...(r % 2 ? [...list].reverse() : list).map((c) => ({ ...c, rep: r })));
let i = 0;
let failed = 0;
for (const c of order) {
  i++;
  const { label, rep, ...cfg } = c;
  const t = Date.now();
  const out = spawnSync('node', [fileURLToPath(new URL('measure2.mjs', import.meta.url)), JSON.stringify(cfg)], { encoding: 'utf8', timeout: 240000 });
  const line = out.stdout.trim().split('\n').at(-1);
  let rec;
  try { rec = JSON.parse(line); delete rec.windows; } catch { rec = { error: (out.stderr || '').split('\n').filter((l) => /Error|error/.test(l)).slice(0, 3).join(' | ') || 'no output' }; }
  appendFileSync(join(OUT, `results-${phase}-${BK.join('')}.jsonl`), JSON.stringify({ label, rep, ...rec }) + '\n');
  const s = rec.summary;
  if (!s) failed++;
  console.log(`${i}/${order.length} ${label} r${rep} ${((Date.now() - t) / 1000).toFixed(0)}s ` + (s ? `fps ${s.fps.med} cpu ${s.rafCpuMs.med} gpu ${s.gpuMs?.med} calls ${s.calls} load ${rec.load1}` : `ERR ${rec.error}`));
}
// A phase with a failed run is incomplete: its table compares fewer reps for some labels than for others.
if (failed) {
  console.log(`PHASE INCOMPLETE ${phase}: ${failed} of ${order.length} runs failed`);
  process.exitCode = 1;
} else console.log('PHASE DONE', phase);
