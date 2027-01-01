// The quality tiers against each other (T58), and optionally against an older build, interleaved and reversed
// across reps. Appends to verify-evidence/perf/results-tiers-<backend>-<size>.jsonl; read it with agg.mjs.
//   node scripts/perf/tiers.mjs <metalUncapped|swiftshaderUncapped> [reps] [--size <w>x<h>] [--before <app port>:<room port>] [--levers]
// `--before` names a second running stack.sh, on an older build that has the tiers too (T58 or later), and asks it the
// same queries. `--levers` measures each automatic step's lever alone, on this build and any `--before` one.
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { OUT } from './env.mjs';

const args = process.argv.slice(2);
const backend = args[0];
if (!['metalUncapped', 'swiftshaderUncapped'].includes(backend)) throw new Error('usage: tiers.mjs <metalUncapped|swiftshaderUncapped> [reps] [--size WxH] [--before app:room] [--levers]');
const reps = Number(args[1]?.startsWith('--') ? 5 : (args[1] ?? 5));
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
const before = option('--before')?.split(':');
const size = option('--size') ?? '1280x720';
const [width, height] = size.split('x').map(Number);
const levers = args.includes('--levers');
const base = { backend, dsf: backend === 'metalUncapped' ? 2 : 1, width, height, view: 'first', noclick: true, bots: 11, windows: 3, seconds: 3, settle: 2500 };

// Low draws at 30 Hz; `hz=0` lifts that so its cost is measured, not its cap.
const queries = levers
  ? { base: 'quality=high', 'dpr=1': 'quality=high&dpr=1', 'shadow=0': 'quality=high&shadow=0', 'smoke=0 tags=0': 'quality=high&smoke=0&tags=0', 'ink=0': 'quality=high&ink=0', 'aa=0': 'quality=high&aa=0' }
  : { High: 'quality=high', Low: 'quality=low&hz=0' };
const configs = [
  ...Object.entries(queries).map(([label, q]) => ({ label: before ? `after ${label}` : label, q, env: {} })),
  ...(before ? Object.entries(queries).map(([label, q]) => ({ label: `before ${label}`, q, env: { PERF_APP_PORT: before[0], PERF_ROOM_PORT: before[1] } })) : []),
];

mkdirSync(OUT, { recursive: true });
const file = join(OUT, `results-tiers-${levers ? 'levers-' : ''}${backend}-${size}.jsonl`);
let failed = 0;
for (let rep = 0; rep < reps; rep++) {
  for (const { label, q, env } of rep % 2 ? [...configs].reverse() : configs) {
    const cfg = { ...base, q: `at=summit${q && `&${q}`}` };
    const out = spawnSync('node', [fileURLToPath(new URL('measure2.mjs', import.meta.url)), JSON.stringify(cfg)], { encoding: 'utf8', timeout: 240_000, env: { ...process.env, ...env } });
    let rec;
    try {
      rec = JSON.parse(out.stdout.trim().split('\n').at(-1));
      delete rec.windows;
    } catch {
      rec = { error: 'no output' };
    }
    // A page error or a missing player means the run measured something else.
    if (rec.summary && (rec.errors.length || rec.remotes !== base.bots)) rec = { error: `errors ${JSON.stringify(rec.errors)}, ${rec.remotes} players drawn`, cfg };
    if (!rec.summary) failed++;
    appendFileSync(file, `${JSON.stringify({ label: `${backend} ${size} ${label}`, rep, ...rec })}\n`);
    const s = rec.summary;
    console.log(`${label} r${rep} ` + (s ? `fps ${s.fps.med} cpu ${s.rafCpuMs.med} busy ${s.mainBusy.med} calls ${s.calls} tris ${s.triangles} dpr ${s.dpr} load ${rec.load1}` : `ERR ${rec.error}`));
  }
}
console.log(failed ? `INCOMPLETE: ${failed} runs failed` : `DONE ${file}`);
if (failed) process.exitCode = 1;
