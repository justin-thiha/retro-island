// Second lever pass on the scratch copy (argv[2]) after patch.mjs: the aim ray.
// The flag itself (aim) is already in perfFlags.ts.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { REPO } from './env.mjs';
const root = process.argv[2] && resolve(process.argv[2]);
if (!root || root === REPO) throw new Error('usage: node scripts/perf/patch2.mjs <scratch copy>, never the working tree');
const edit = (rel, pairs) => { const p = join(root, rel); let s = readFileSync(p, 'utf8'); for (const [a, b] of pairs) { if (!s.includes(a)) throw new Error(`${rel}: missing ${a}`); s = s.replace(a, b); } writeFileSync(p, s); };
edit('src/world/AimRay.tsx', [
  ["import ", "import { PF } from '../perfFlags';\nimport "],
  ['    useClientStore.getState().setAim(castAim(', '    if (PF.aim) useClientStore.getState().setAim(castAim('],
]);
console.log('patch2 ok');
