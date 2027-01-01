// Dev only: `?study=<view>` holds the camera on one of the look-dev lab's framings
// (art/island/lab.html), so a screenshot of the game lines up with its reference render.
// `?study=x,y,z,tx,ty,tz` looks from one point at another.
// `?study=<stop>-approach` looks at a station from the trail on the way to it.

import { useFrame } from '@react-three/fiber';
import { MathUtils, type PerspectiveCamera } from 'three';
import type { Ground } from '../ground/ground';
import { nearestHorizonIsland } from '../ground/height';
import { WHIRLPOOL } from '../whirlpool';
import { STOP_ORDER, STOPS, isStopId, type StopId } from '../ground/stops';

type Vec = readonly [number, number, number];
interface Framing {
  readonly pos: Vec;
  readonly target: Vec;
  readonly fov: number;
}

const STUDY: Readonly<Record<StopId, { dist: number; side: number; h: number }>> = {
  fire: { dist: 12, side: 0.35, h: 4.5 },
  signs: { dist: 11, side: -0.5, h: 4 },
  meadow: { dist: 19, side: 0.3, h: 6 },
  stack: { dist: 14, side: -0.4, h: 5 },
  ridge: { dist: 20, side: 0.45, h: 5 },
  summit: { dist: 13, side: -0.3, h: 4 },
};

function stationFraming(id: StopId, ground: Ground): Framing {
  const s = STOPS[id];
  const st = STUDY[id];
  const i = STOP_ORDER.indexOf(id);
  const y0 = ground.heightAt(s.x, s.z);
  const nb = id === 'fire' ? STOPS.signs : id === 'summit' ? STOPS.ridge : STOPS[STOP_ORDER[i + 1]!];
  let dx = s.x - nb.x;
  let dz = s.z - nb.z;
  if (id !== 'fire' && id !== 'summit') [dx, dz] = [-dx, -dz];
  const len = Math.hypot(dx, dz);
  dx /= len;
  dz /= len;
  const back = id === 'fire' || id === 'summit' ? 1 : -1;
  const px = s.x + dx * back * st.dist - dz * st.dist * st.side;
  const pz = s.z + dz * back * st.dist + dx * st.dist * st.side;
  const py = Math.max(ground.heightAt(px, pz) + 2.2, y0 + st.h);
  return { pos: [px, py, pz], target: [s.x, y0 + 1.6, s.z], fov: 40 };
}

// How far back along the trail each approach stands, in trail points (about 1.3 m each):
// toward the previous stop, or from the signs side for the fire, clear of the monoliths.
const APPROACH: Readonly<Record<StopId, number>> = { fire: 20, signs: -18, meadow: -20, stack: -14, ridge: -14, summit: -14 };

/** Coming up the trail toward a station, high enough to see it over the slope. */
function approachFraming(id: StopId, ground: Ground): Framing {
  const s = STOPS[id];
  const dist = (p: { x: number; z: number }) => Math.hypot(p.x - s.x, p.z - s.z);
  const near = ground.trail.reduce((best, p, i) => (dist(p) < dist(ground.trail[best]!) ? i : best), 0);
  const from = ground.trail[Math.min(ground.trail.length - 1, Math.max(0, near + APPROACH[id]))]!;
  const y0 = ground.heightAt(s.x, s.z);
  return { pos: [from.x, Math.max(ground.heightAt(from.x, from.z) + 5, y0 + 7), from.z], target: [s.x, y0 + 2, s.z], fov: 55 };
}

function framing(view: string, ground: Ground): Framing | null {
  const approach = view.endsWith('-approach') ? view.slice(0, -'-approach'.length) : null;
  if (approach !== null && isStopId(approach)) return approachFraming(approach, ground);
  const spots = view.split(',').map(Number);
  if (spots.length === 6 && spots.every(Number.isFinite)) {
    const [x, y, z, tx, ty, tz] = spots as [number, number, number, number, number, number];
    return { pos: [x, y, z], target: [tx, ty, tz], fov: 32 };
  }
  if (view === 'trail') {
    const a = STOPS.signs;
    const st = STOPS.stack;
    return { pos: [a.x - 7, ground.heightAt(a.x - 6, a.z + 6) + 4.2, a.z + 7], target: [st.x, ground.heightAt(st.x, st.z) + 6, st.z], fov: 55 };
  }
  // From the sea side of the campfire, clear of its beacon, down the beach to the water.
  if (view === 'beach') {
    const s = STOPS.fire;
    return { pos: [s.x - 5, ground.heightAt(s.x, s.z) + 2.2, s.z + 5], target: [s.x - 16, 0, s.z + 16], fov: 55 };
  }
  if (view === 'island') return { pos: [-120, 95, 135], target: [-2, 6, -4], fov: 42 };
  // From the summit out over the open sea to the nearest horizon island.
  if (view === 'horizon') {
    const s = STOPS.summit;
    const far = nearestHorizonIsland(s.x, s.z);
    return { pos: [s.x, ground.heightAt(s.x, s.z) + 4, s.z], target: [far.x, far.peak * 0.5, far.z], fov: 50 };
  }
  // From the slope above the whirlpool, looking down into its funnel.
  if (view === 'whirlpool') {
    const s = STOPS.summit;
    const d = Math.hypot(s.x - WHIRLPOOL.x, s.z - WHIRLPOOL.z);
    const [px, pz] = [WHIRLPOOL.x + ((s.x - WHIRLPOOL.x) / d) * 16, WHIRLPOOL.z + ((s.z - WHIRLPOOL.z) / d) * 16];
    return { pos: [px, Math.max(ground.heightAt(px, pz), 0) + 9, pz], target: [WHIRLPOOL.x, -0.5, WHIRLPOOL.z], fov: 50 };
  }
  // The lab's view of the ball, the planes and their crate by the campfire (art/island/throwables.png).
  if (view === 'throwables') {
    const s = STOPS.fire;
    const y = ground.heightAt(s.x, s.z);
    return { pos: [s.x + 4.2, y + 2.9, s.z + 11], target: [s.x + 1.2, y + 0.8, s.z + 3], fov: 34 };
  }
  return isStopId(view) ? stationFraming(view, ground) : null;
}

/** Each frame after the rig, so the study framing wins over the player camera. */
export function StudyCamera({ ground }: { ground: Ground }) {
  const view = new URLSearchParams(window.location.search).get('study');
  const f = view ? framing(view, ground) : null;
  useFrame(({ camera }) => {
    if (!f) return;
    const cam = camera as PerspectiveCamera;
    cam.position.set(...f.pos);
    cam.lookAt(...f.target);
    // The lab frames at 16:10; a wider window keeps its horizontal view.
    const aspect = cam.aspect;
    cam.fov = aspect >= 1.6 ? f.fov : MathUtils.radToDeg(2 * Math.atan((Math.tan(MathUtils.degToRad(f.fov) / 2) * 1.6) / aspect));
    cam.updateProjectionMatrix();
  }, 0.5);
  return null;
}
