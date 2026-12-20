// Where the perf tools read and write, and which stack they measure. Nothing here names a
// machine: paths come from this file's place in the repo, ports from scripts/ports.mjs.
//   PERF_APP_PORT, PERF_ROOM_PORT  serve and measure on these ports instead of dev-all's.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { devPorts, HOST } from '../ports.mjs';

export const REPO = fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, '');
/** Git-ignored: the scratch copy, its build and every results file. */
export const OUT = join(REPO, 'verify-evidence', 'perf');
export const SCRATCH = join(OUT, 'scratch');
export const DIST = join(OUT, 'dist');

const dev = devPorts(REPO);
export const APP_PORT = Number(process.env.PERF_APP_PORT ?? dev.vite);
export const ROOM_PORT = Number(process.env.PERF_ROOM_PORT ?? dev.room);
export const APP = `http://${HOST}:${APP_PORT}/`;
export const ROOM = `${HOST}:${ROOM_PORT}`;

const proto = readFileSync(join(REPO, 'src/net/protocol.ts'), 'utf8');
export const PALETTE = [...proto.match(/export const PALETTE = \[([\s\S]*?)\]/)[1].matchAll(/'(#[0-9A-F]{6})'/g)].map((m) => m[1]);
const names = proto.match(/export const PALETTE_NAMES[^{]*\{([\s\S]*?)\};/)[1];
export const PALETTE_NAMES = Object.fromEntries([...names.matchAll(/'(#[0-9A-F]{6})': '([^']+)'/g)].map((m) => [m[1], m[2]]));

// When run as a script, prints the ports for stack.sh.
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(`${APP_PORT} ${ROOM_PORT}`);
