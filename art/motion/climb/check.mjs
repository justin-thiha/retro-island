// Checks that motion.json's climb values match the lab's Haul, and that build.py's climb() gives the
// same pose and length as climb.js for every move, and puts the new channels on the bones.
// Run from the repo root: node art/motion/climb/check.mjs   (needs Blender)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import './climb.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
const { Climb } = globalThis;
const { name, ...lab } = Climb.styles.haul;
const { values } = JSON.parse(fs.readFileSync(path.join(dir, '../motion.json'), 'utf8')).climb;
if (!isDeepStrictEqual(values, lab)) { console.error('motion.json climb.values differ from Haul in climb.js'); process.exit(1); }

const CASES = [
  ...[[0, 1], [0, -1], [1, 0], [-1, 0]].flatMap((d) => [0, 0.5, 1].map((tired) => ({ move: 'climb', dir: d, tired }))),
  { move: 'climb', ladder: true }, { move: 'climb', ladder: true, tired: 1 },
  { move: 'hold' }, { move: 'grab', from: 'walk' }, { move: 'grab', from: 'jump' }, { move: 'mantle' }, { move: 'letgo' }, { move: 'slip' },
];
const seconds = (o) => {
  if (o.move === 'climb') { const r = Climb.rate(values, o.tired, o.ladder); return r.beatS * r.beats; }
  return { hold: (2 * Math.PI) / 2.1, grab: values.grabS, mantle: values.mantleS, letgo: values.letGoS, slip: values.slipS }[o.move];
};
const LONG = 1.6; // past the end of every one-off move, and more than a whole cycle
const samples = CASES.map((o) => ({ ...o, seconds: seconds(o), poses: Array.from({ length: 81 }, (_, i) => { const t = (i / 80) * LONG; return { t, ...Climb.pose(values, o.move, t, o) }; }) }));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'climb-'));
const file = path.join(tmp, 'samples.json');
fs.writeFileSync(file, JSON.stringify({ values, samples }));
const run = spawnSync('blender', ['-b', '--python-exit-code', '1', '-P', path.join(dir, 'check.py'), '--', file], { encoding: 'utf8' });
fs.rmSync(tmp, { recursive: true });
const said = `${run.stdout ?? ''}${run.stderr ?? run.error}`;
console.log(said.split('\n').filter((l) => /^climb|Error|error/.test(l)).join('\n'));
if (run.status !== 0 || !/^climb\(\) matches/m.test(said)) { console.error(run.error ?? 'climb() check failed'); process.exit(1); }
