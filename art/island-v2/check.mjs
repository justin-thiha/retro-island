// Checks the island v2 layout against D23 and T104: trail length and walk time, the trail
// walkable end to end with no climbing, no trail in water, and room in the tunnel and under
// the bridge. Then checks that look.json agrees with it and has lost nothing. Usage, from the repo root: node art/island-v2/check.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const sandbox = {};
vm.runInNewContext(fs.readFileSync(path.join(dir, 'layout.js'), 'utf8'), sandbox);
const L = sandbox.IslandV2;

const WALK_SPEED = 11; // src/world/player/controller.ts
const SLOPE_EASY = 0.35; // full speed up to this grade
const { trail } = L;
const length = trail[trail.length - 1].s;

// Grade along the ground a walker actually stands on: the carved terrain on path spans,
// the deck or tunnel floor on the others.
const floor = (p) => (p.kind === 'path' ? L.heightAt(p.x, p.z) : p.y);
let maxGrade = 0, maxAt = null, wet = [], steep = 0;
for (let i = 2; i < trail.length; i += 1) {
  const a = trail[i - 2], b = trail[i];
  const g = Math.abs(floor(b) - floor(a)) / (b.s - a.s);
  if (g > maxGrade) { maxGrade = g; maxAt = b; }
  if (g > SLOPE_EASY) steep++;
  if (b.kind === 'path' && floor(b) < 0.2) wet.push(b);
}
const tunnel = trail.filter((p) => p.kind === 'tunnel');
const roof = Math.min(...tunnel.slice(Math.floor(tunnel.length * 0.15), Math.ceil(tunnel.length * 0.85)).map((p) => L.landHeight(p.x, p.z) - p.y));
const bridge = trail.filter((p) => p.kind === 'bridge');
const drop = Math.max(...bridge.map((p) => p.y - (L.waterAt(p.x, p.z) ?? L.heightAt(p.x, p.z))));
const summitH = L.STOP_H.summit;

// Sight from the trail view (the lab's camera by the signposts) to a point 3 m above each stop.
const eye = { x: L.STOPS.signs.x - 8, z: L.STOPS.signs.z + 8 }; eye.y = L.heightAt(eye.x, eye.z) + 5;
const hidden = L.STOP_ORDER.filter((id) => {
  const s = L.STOPS[id];
  for (let u = 0.01; u < 0.97; u += 0.004) if (eye.y + (L.STOP_H[id] + 3 - eye.y) * u < L.heightAt(eye.x + (s.x - eye.x) * u, eye.z + (s.z - eye.z) * u)) return true;
  return false;
});
// Water that stands more than a step above the bank beside it would hang in the air.
const spill = L.river.filter((p) => {
  if (Math.abs(p.s - L.falls.s) < 5 || L.landHeight(p.x, p.z) < 1) return false; // the falls themselves, and the sea
  for (let a = 0; a < 2 * Math.PI; a += 0.2) {
    const x = p.x + Math.cos(a) * (p.width + 3), z = p.z + Math.sin(a) * (p.width + 3);
    if (L.nearestRiver(x, z).d > p.width + 2 && L.heightAt(x, z) < p.bed - 0.6) return true;
  }
  return false;
});
const lighthouse = L.heightAt(L.LIGHTHOUSE.x, L.LIGHTHOUSE.z);

const rows = [
  ['Trail length', `${length.toFixed(0)} m`, length >= 850 && length <= 1150],
  ['Walk time', `${(length / WALK_SPEED).toFixed(0)} s`, length / WALK_SPEED >= 75 && length / WALK_SPEED <= 105],
  ['Steepest trail grade', `${maxGrade.toFixed(2)} at (${maxAt.x.toFixed(0)}, ${maxAt.z.toFixed(0)})`, maxGrade <= SLOPE_EASY],
  ['Trail samples over full-speed grade', String(steep), steep === 0],
  ['Trail samples in water', String(wet.length), wet.length === 0],
  ['Tunnel: least rock above the floor', `${roof.toFixed(1)} m`, roof >= 5],
  ['Bridge: highest drop to the river', `${drop.toFixed(1)} m`, drop >= 8],
  ['Stops hidden from the trail view', hidden.join(', ') || '0', hidden.length === 0],
  ['River samples above their banks', String(spill.length), spill.length === 0],
  ['Lighthouse ground', `${lighthouse.toFixed(1)} m`, lighthouse >= 1.5],
  ['Summit height', `${summitH.toFixed(0)} m`, summitH >= 70],
  ...L.STOP_ORDER.map((id) => [`Stop ${id}`, `(${L.STOPS[id].x}, ${L.STOPS[id].z}) at ${L.STOP_H[id].toFixed(1)} m`, L.STOP_H[id] > 0.5]),
];
// look.json carries the hand-off. Its layout must match layout.js, and nothing chosen for today's island may be missing.
const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
const look = read('look.json'), today = read('../island/look.json');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const lookStops = L.STOP_ORDER.every((id) => { const s = look.stations[id]?.stop, t = L.STOPS[id]; return s && s.x === t.x && s.z === t.z && s.r === t.r && Math.abs(s.y - L.STOP_H[id]) < 0.06; });
const near = (a, b) => a && b && ['x', 'y', 'z'].every((k) => b[k] === undefined || Math.abs(a[k] - b[k]) < 0.06);
const SP = L.SET_PIECES, P = look.setPieces;
const placed = near(P.bridge?.from, SP.bridge.a) && near(P.bridge?.to, SP.bridge.b) && near(P.bridge?.falls, { x: L.falls.x, z: L.falls.z })
  && near(P.tunnel?.from, SP.tunnel.a) && near(P.tunnel?.to, SP.tunnel.b) && near(P.arch?.at, SP.tunnel.arch) && same(P.switchbacks?.focus, SP.switchbacks.focus)
  && near(P.lighthouse?.at, { x: L.LIGHTHOUSE.x, y: lighthouse, z: L.LIGHTHOUSE.z }) && P.lighthouse?.height === L.LIGHTHOUSE.height
  && same(look.layout.lighthouseSpur, L.LIGHTHOUSE_SPUR) && same(look.layout.stopOrder, L.STOP_ORDER) && look.layout.trail.length === Math.round(length);
const lostRoles = Object.keys(today.palette).filter((r) => !look.palette[r]);
const lostPaths = look.carriedOver.paths.filter((p) => p.split('.').reduce((o, k) => o?.[k], today) === undefined);
const images = [look.references.island, look.references.trail, ...look.references.sky, ...Object.values({ ...look.stations, ...look.setPieces }).map((s) => s.reference)].filter((f) => !fs.existsSync(path.join(dir, f)));
rows.push(
  ['look.json: stops match layout.js', '', lookStops],
  ['look.json: trail and river match', '', same(look.layout.trailPoints, L.TRAIL_POINTS) && same(look.river.points, L.RIVER)],
  ['look.json: set pieces and spur match', '', placed],
  ["look.json: today's palette roles kept", lostRoles.join(', '), lostRoles.length === 0],
  ['look.json: carried-over paths exist', lostPaths.join(', '), lostPaths.length === 0],
  ['look.json: reference renders exist', images.join(', '), images.length === 0],
);

let ok = true;
for (const [k, v, pass] of rows) { console.log(`${pass ? 'ok  ' : 'FAIL'} ${k.padEnd(38)} ${v}`); ok &&= pass; }
process.exit(ok ? 0 : 1);
