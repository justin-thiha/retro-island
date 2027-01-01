// The island's scatter (trees, rocks, flowers, clouds) and the Ground the game walks on.
// A port of the look-dev lab's scatter rules (art/island/lab.html) with its seeds, so the
// game places every tree where the reference renders show it.

import look from '../../../art/island/look.json';
import type { PaletteRole } from '../look/palette';
import { nearestTrailPoint, type Collider, type Ground, type TrailPoint } from './ground';
import { CAVE } from '../stations/cave';
import { SIGN_COLLIDERS } from '../stations/topicSign';
import { PLINTH_RADIUS } from '../stations/crystal';
import { CRYSTAL } from '../stations/station';
import { HORIZON_ISLANDS } from './height';
import { mulberry32, proceduralGround } from './procedural';
import { STOP_ORDER, STOPS } from './stops';

export interface Tree {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly scale: number;
  readonly yaw: number;
  /** Pines grow up the mountain, round trees below. */
  readonly kind: 'round' | 'pine';
  /** The crown's palette role, one of look.json trees.crowns. */
  readonly crown: PaletteRole;
}

export const CROWNS: readonly PaletteRole[] = look.trees.crowns as PaletteRole[];

export interface Shed extends Collider {
  /** The footing's top, where the walls stand: the highest ground under the footprint. */
  readonly floor: number;
  /** The lowest ground under the footprint; the footing reaches below it. */
  readonly base: number;
  /** Turns the door (local +z) to face the nearest trail point. */
  readonly yaw: number;
}

export interface Rock extends Collider {
  readonly y: number;
  readonly yaw: number;
}

export interface Flower {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
}

export interface Puff {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly r: number;
}

export interface Cloud {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Metres per second along +x. */
  readonly speed: number;
  readonly puffs: readonly Puff[];
}

export interface IslandScatter {
  readonly trees: readonly Tree[];
  readonly shed: Shed;
  readonly rocks: readonly Rock[];
  readonly flowers: readonly Flower[];
  readonly clouds: readonly Cloud[];
}

const PINE_LINE = 12;
const TREES = 150;
const MEADOW_FLOWERS = 60;
const CLOUDS = 9;
/** A tree's trunk blocks the player within this many metres per unit of tree scale. */
const TRUNK_RADIUS = 0.35;

function clearOfPaths(trail: readonly TrailPoint[], x: number, z: number, pad: number): boolean {
  return (
    STOP_ORDER.every((id) => Math.hypot(x - STOPS[id].x, z - STOPS[id].z) >= STOPS[id].r * 1.5 + pad) &&
    trail.every((p) => Math.hypot(x - p.x, z - p.z) >= 5 + pad)
  );
}

function trees(ground: Ground): Tree[] {
  const rnd = mulberry32(7);
  const out: Tree[] = [];
  for (let guard = 0; guard < 3000 && out.length < TREES; guard++) {
    const x = (rnd() - 0.5) * 200;
    const z = (rnd() - 0.5) * 200;
    const y = ground.heightAt(x, z);
    if (y < 1.3 || y > 27 || !clearOfPaths(ground.trail, x, z, 1.5)) continue;
    if (ground.colliders.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + 2)) continue;
    const slope =
      Math.abs(ground.heightAt(x + 1, z) - ground.heightAt(x - 1, z)) + Math.abs(ground.heightAt(x, z + 1) - ground.heightAt(x, z - 1));
    if (slope > 2.2) continue;
    const scale = 0.8 + rnd() * 0.7;
    rnd(); // the lab's crown shade; drawn so every later tree keeps the lab's place
    const yaw = rnd() * 3;
    rnd(); // the lab's second crown, likewise
    out.push({ x, y, z, scale, yaw, kind: y > PINE_LINE ? 'pine' : 'round', crown: 'foliage' });
  }
  return out;
}

/** look.json's tree count for each horizon island, round trees on its dry middle. */
function horizonTrees(ground: Ground): Tree[] {
  const rnd = mulberry32(13);
  return HORIZON_ISLANDS.flatMap((island) => {
    const out: Tree[] = [];
    for (let guard = 0; guard < 400 && out.length < island.trees; guard++) {
      const a = rnd() * Math.PI * 2;
      const d = Math.sqrt(rnd()) * island.r * 0.55;
      const x = island.x + Math.cos(a) * d;
      const z = island.z + Math.sin(a) * d;
      const y = ground.heightAt(x, z);
      const scale = 0.8 + rnd() * 0.6;
      rnd();
      if (y < 1.3 || out.some((t) => Math.hypot(t.x - x, t.z - z) < 5)) continue;
      out.push({ x, y, z, scale, yaw: a * 2, kind: 'round', crown: 'foliage' });
    }
    return out;
  });
}

function flowers(ground: Ground): Flower[] {
  const rnd = mulberry32(5);
  const { x: cx, z: cz } = STOPS.meadow;
  return Array.from({ length: MEADOW_FLOWERS }, () => {
    const a = rnd() * Math.PI * 2;
    const r = 9 + rnd() * 10;
    const x = cx + Math.cos(a) * r;
    const z = cz + Math.sin(a) * r;
    return { x, y: ground.heightAt(x, z), z, yaw: a * 3 };
  });
}

function clouds(): Cloud[] {
  const rnd = mulberry32(3);
  return Array.from({ length: CLOUDS }, (_, i) => {
    const n = 4 + Math.floor(rnd() * 3);
    const puffs = Array.from({ length: n }, (_, j) => {
      const r = 5 + rnd() * 5;
      return { x: (j - n / 2) * 6 + rnd() * 3, y: rnd() * 2, z: rnd() * 5, r };
    });
    const a = (i / CLOUDS) * Math.PI * 2 + rnd();
    const x = Math.cos(a) * (150 + rnd() * 120);
    const y = 70 + rnd() * 30;
    const z = Math.sin(a) * (150 + rnd() * 120);
    return { x, y, z, speed: 0.6 + rnd() * 0.8, puffs };
  });
}

/** A seeded crown per tree, drawn apart from placement so recolouring never moves a tree. */
function paintCrowns(list: readonly Tree[]): Tree[] {
  const rnd = mulberry32(29);
  return list.map((t) => ({ ...t, crown: CROWNS[Math.floor(rnd() * CROWNS.length)]! }));
}

/** The shed's footprint as a collider just wider than its half-diagonal. */
function shed(ground: Ground): Shed {
  const { x, z, width, depth } = look.shed;
  const r = Math.hypot(width, depth) / 2 + 0.1;
  const heights = [[0, 0], ...Array.from({ length: 12 }, (_, k) => [Math.cos((k / 12) * Math.PI * 2) * r, Math.sin((k / 12) * Math.PI * 2) * r])].map(
    ([dx, dz]) => ground.heightAt(x + dx!, z + dz!),
  );
  const to = nearestTrailPoint(ground, x, z);
  return { x, z, r, floor: Math.max(...heights), base: Math.min(...heights), yaw: Math.atan2(to.x - x, to.z - z) };
}

/** Seeded and pure: the same ground always yields the same island. */
export function islandScatter(ground: Ground): IslandScatter {
  const hut = shed(ground);
  const grown = [...trees(ground), ...horizonTrees(ground)].filter((t) => Math.hypot(t.x - hut.x, t.z - hut.z) > hut.r + 2);
  return {
    trees: paintCrowns(grown),
    shed: hut,
    rocks: ground.colliders.map((c, i) => ({ ...c, y: ground.heightAt(c.x, c.z), yaw: i * 1.3 })),
    flowers: flowers(ground),
    clouds: clouds(),
  };
}

export const ISLAND = islandScatter(proceduralGround);

/** The procedural heightfield and trail, with every visible trunk added to the rocks as a collider. */
export const islandGround: Ground = {
  ...proceduralGround,
  colliders: [
    ...proceduralGround.colliders,
    ...ISLAND.trees.map((t) => ({ x: t.x, z: t.z, r: TRUNK_RADIUS * t.scale })),
    { x: ISLAND.shed.x, z: ISLAND.shed.z, r: ISLAND.shed.r },
    // The crystal's collar stands proud of the slope on its downhill side; walking into it put the eye inside.
    { x: CRYSTAL.position.x, z: CRYSTAL.position.z, r: PLINTH_RADIUS },
    { x: CAVE.x, z: CAVE.z, r: CAVE.r },
    ...SIGN_COLLIDERS,
  ],
};
