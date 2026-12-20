import { describe, expect, test } from 'vitest';
import { nearestTrailPoint, type Collider, type Ground, type TrailPoint } from '../ground/ground';
import { islandGround } from '../ground/island';
import { STOPS } from '../ground/stops';
import { HORIZON_ISLANDS, SWIM_FLOOR } from '../ground/height';
import {
  carriedAt,
  dismount,
  GRAVITY,
  launch,
  AIR_PUSH,
  DIVE_TIME,
  fadeAlpha,
  hasDived,
  isSwimming,
  RESPAWN_TIME,
  spawnAt,
  step,
  WALK_SPEED,
  WORLD_EDGE,
  type PlayerInput,
  type PlayerState,
} from './controller';

function stubGround(
  heightAt: (x: number, z: number) => number,
  opts: { trail?: TrailPoint[]; colliders?: Collider[]; water?: (x: number, z: number) => boolean } = {},
): Ground {
  return {
    heightAt,
    isWater: opts.water ?? (() => false),
    colliders: opts.colliders ?? [],
    trail: opts.trail ?? [{ x: 1000, z: 1000 }],
  };
}

const flat = stubGround(() => 0);

// yaw such that "forward" points along (dx, dz)
function yawToward(dx: number, dz: number): number {
  return Math.atan2(-dx, -dz);
}

function hold(state: PlayerState, input: PlayerInput, ground: Ground, seconds: number, dt: number) {
  let s = state;
  const frames = Math.round(seconds / dt);
  for (let i = 0; i < frames; i++) s = step(s, input, ground, dt, 'closed', null);
  return s;
}

function planar(a: PlayerState, b: PlayerState): number {
  return Math.hypot(b.position.x - a.position.x, b.position.z - a.position.z);
}

const forwardX: PlayerInput = { forward: 1, right: 0, run: false, jump: false, yaw: yawToward(1, 0) };

describe('frame-rate independence', () => {
  test.each([
    ['flat stub', flat, 0, 0, yawToward(1, 0)],
    ['island, from the fire towards the meadow', islandGround, -48, 63, -Math.PI / 4],
  ])('3 s of W covers the same distance at 10 and 60 fps on %s', (_, ground, x, z, yaw) => {
    const start = spawnAt(ground, x, z);
    const input = { ...forwardX, yaw };
    const slow = planar(start, hold(start, input, ground, 3, 1 / 10));
    const fast = planar(start, hold(start, input, ground, 3, 1 / 60));
    expect(fast).toBeGreaterThan(20);
    expect(Math.abs(slow - fast) / fast).toBeLessThan(0.01);
  });

  test('a jump follows the same arc at 10 and 60 fps', () => {
    const jump = { ...forwardX, forward: 0, jump: true };
    const heightsEveryTenth = (dt: number) => {
      const perTenth = Math.round(0.1 / dt);
      let s = spawnAt(flat, 0, 0);
      const ys: number[] = [];
      let apex = 0;
      for (let i = 1; i <= 8 * perTenth; i++) {
        s = step(s, i === 1 ? jump : { ...jump, jump: false }, flat, dt, 'closed', null);
        apex = Math.max(apex, s.position.y);
        if (i % perTenth === 0) ys.push(s.position.y);
      }
      return { ys, apex, landed: s.mode.kind };
    };
    const slow = heightsEveryTenth(1 / 10);
    const fast = heightsEveryTenth(1 / 60);
    expect(fast.apex).toBeGreaterThan(1.8);
    expect(fast.apex).toBeLessThan(2.1);
    expect(fast.landed).toBe('grounded');
    expect(slow.ys.some((y) => y > 1.5)).toBe(true);
    slow.ys.forEach((y, i) => expect(y).toBeCloseTo(fast.ys[i]!, 6));
  });

  test('a tab-switch spike of several seconds advances at most a quarter second', () => {
    const start = spawnAt(flat, 0, 0);
    const after = step(start, forwardX, flat, 5, 'closed', null);
    expect(planar(start, after)).toBeLessThanOrEqual(11 * 0.25 + 1e-9);
  });
});

describe('slopes', () => {
  const wall = (x: number) => (x > 5 ? (x - 5) * 2 : 0);

  test('a steep wall blocks walking uphill', () => {
    const ground = stubGround(wall);
    const end = hold(spawnAt(ground, 0, 0), forwardX, ground, 3, 1 / 60);
    expect(end.position.x).toBeGreaterThan(4);
    expect(end.position.x).toBeLessThan(5.5);
  });

  test('the same wall never blocks walking downhill', () => {
    const ground = stubGround(wall);
    const down = { ...forwardX, yaw: yawToward(-1, 0) };
    const end = hold(spawnAt(ground, 15, 0), down, ground, 3, 1 / 60);
    expect(end.position.x).toBeLessThan(-10);
  });

  test('the wall does not block within a few units of the trail', () => {
    const ground = stubGround(wall, { trail: [{ x: 8, z: 0 }] });
    const end = hold(spawnAt(ground, 0, 0), forwardX, ground, 3, 1 / 60);
    expect(end.position.x).toBeGreaterThan(10);
  });

  test('a gentle uphill slows the walk without stopping it', () => {
    const ground = stubGround((x) => x * 0.6);
    const start = spawnAt(ground, 0, 0);
    const climbed = planar(start, hold(start, forwardX, ground, 1, 1 / 60));
    expect(climbed).toBeGreaterThan(4);
    expect(climbed).toBeLessThan(10);
  });

  test('the procedural trail is walkable end to end, summit climb included', () => {
    const ground = islandGround;
    const trail = ground.trail;
    const first = trail[0]!;
    let s = spawnAt(ground, first.x, first.z);
    let next = 1;
    let t = 0;
    while (next < trail.length && t < 60) {
      const target = trail[next]!;
      const dx = target.x - s.position.x;
      const dz = target.z - s.position.z;
      if (Math.hypot(dx, dz) < 0.4) {
        next++;
        continue;
      }
      s = step(s, { ...forwardX, yaw: yawToward(dx, dz) }, ground, 1 / 30, 'closed', null);
      expect(s.mode.kind).not.toBe('respawning');
      t += 1 / 30;
    }
    expect(next).toBe(trail.length);
    expect(Math.hypot(s.position.x - STOPS.summit.x, s.position.z - STOPS.summit.z)).toBeLessThan(0.5);
  });
});

describe('colliders', () => {
  test('the player stops at a collider instead of walking through it', () => {
    const ground = stubGround(() => 0, { colliders: [{ x: 5, z: 0, r: 1 }] });
    const end = hold(spawnAt(ground, 0, 0), forwardX, ground, 2, 1 / 60);
    expect(end.position.x).toBeLessThan(5);
    expect(Math.hypot(end.position.x - 5, end.position.z)).toBeGreaterThanOrEqual(1.5 - 1e-9);
  });
});

describe('water', () => {
  test('walking into water fades, ignores input, and ends grounded on the nearest trail point', () => {
    const trail = [
      { x: 0, z: 0 },
      { x: -4, z: 6 },
      { x: 30, z: 30 },
    ];
    const ground = stubGround(() => 1, { trail, water: (x) => x < -10 });
    const west = { ...forwardX, yaw: yawToward(-1, 0) };
    let s = spawnAt(ground, -5, 3);
    let entry: PlayerState | undefined;
    for (let i = 0; i < 120 && s.mode.kind !== 'respawning'; i++) {
      s = step(s, west, ground, 1 / 60, 'closed', null);
      entry = s;
    }
    expect(s.mode.kind).toBe('respawning');
    expect(entry!.position.x).toBeLessThan(-10);

    let t = 0;
    while (s.mode.kind === 'respawning') {
      s = step(s, west, ground, 1 / 60, 'closed', null);
      t += 1 / 60;
    }
    expect(t).toBeCloseTo(RESPAWN_TIME, 1);
    expect(s.position).toEqual({ x: -4, y: 1, z: 6 });
  });

  test('walking off the procedural island lands on the nearest trail point', () => {
    const ground = islandGround;
    const out = { ...forwardX, yaw: -Math.PI / 4, forward: -1 };
    let s = spawnAt(ground, -48, 63);
    let i = 0;
    while (s.mode.kind !== 'respawning' && i++ < 600) s = step(s, out, ground, 1 / 60, 'closed', null);
    expect(s.mode.kind).toBe('respawning');
    const expected = nearestTrailPoint(ground, s.position.x, s.position.z);
    while (s.mode.kind === 'respawning') s = step(s, out, ground, 1 / 60, 'closed', null);
    expect(s.position.x).toBe(expected.x);
    expect(s.position.z).toBe(expected.z);
    expect(ground.isWater(s.position.x, s.position.z)).toBe(false);
  });
});

describe('carried and flung (T41)', () => {
  const still: PlayerInput = { forward: 0, right: 0, run: false, jump: false, yaw: 0 };

  test('a carried player ignores the keys and time', () => {
    const s = carriedAt({ x: 1, y: 3, z: 2 });
    expect(step(s, { ...forwardX, jump: true }, flat, 0.5, 'closed', null)).toBe(s);
  });

  test('dismounting falls from the roof to the ground', () => {
    const s = hold(dismount(carriedAt({ x: 0, y: 2.5, z: 0 })), still, flat, 1.5, 1 / 60);
    expect(s.mode.kind).toBe('grounded');
    expect(s.position.y).toBe(0);
  });

  test('a flung player follows the ballistic arc whatever keys are held, then lands', () => {
    const v = { x: 6, y: 9, z: 0 };
    const flight = (2 * v.y) / GRAVITY;
    let s = launch(spawnAt(flat, 0, 0), v);
    const back: PlayerInput = { ...forwardX, yaw: yawToward(-1, 0) };
    let t = 0;
    while (s.mode.kind === 'flung' && t < 3) {
      s = step(s, back, flat, 1 / 60, 'closed', null);
      t += 1 / 60;
    }
    expect(s.mode.kind).toBe('grounded');
    expect(t).toBeCloseTo(flight, 1);
    expect(s.position.x).toBeCloseTo(v.x * flight, 0);
  });

  test('a fling into closed water respawns, into the open sea it swims', () => {
    const sea = stubGround(() => -6, { water: () => true, trail: [{ x: 0, z: 0 }] });
    const fling = (rule: 'closed' | 'open') => {
      let s = launch({ position: { x: 0, y: 2, z: 0 }, mode: { kind: 'grounded' } }, { x: 3, y: 4, z: 0 });
      for (let i = 0; i < 180 && s.mode.kind === 'flung'; i++) s = step(s, still, sea, 1 / 60, rule, null);
      return s;
    };
    expect(fling('closed').mode.kind).toBe('respawning');
    const open = fling('open');
    expect(open.mode.kind).not.toBe('respawning');
    expect(open.position.y).toBeCloseTo(SWIM_FLOOR, 5);
  });

  test('a fling lands the same at 10 and 60 fps', () => {
    const run = (dt: number) => hold(launch(spawnAt(flat, 0, 0), { x: 5, y: 8, z: 2 }), still, flat, 1.2, dt).position;
    const slow = run(1 / 10), fast = run(1 / 60);
    expect(Math.hypot(slow.x - fast.x, slow.z - fast.z)).toBeLessThan(0.05);
  });

  test('a fling that comes down in the sea respawns on the trail', () => {
    const trail = [{ x: 0, z: 0 }];
    const ground = stubGround(() => -2, { trail, water: (x) => x > 3 });
    const s = hold(launch(spawnAt(ground, 0, 0), { x: 10, y: 5, z: 0 }), still, ground, 0.5, 1 / 60);
    expect(s.mode.kind).toBe('respawning');
  });

  test('a respawning player cannot be launched', () => {
    const s: PlayerState = { position: { x: 0, y: 0, z: 0 }, mode: { kind: 'respawning', t: 0.1, to: { x: 0, z: 0 } } };
    expect(launch(s, { x: 1, y: 1, z: 1 })).toBe(s);
  });
});

describe('the open sea', () => {
  const run = (from: PlayerState, input: PlayerInput, ground: Ground, seconds: number) => {
    let s = from;
    const trace: PlayerState[] = [];
    for (let i = 0; i < seconds * 60; i++) {
      s = step(s, input, ground, 1 / 60, 'open', null);
      trace.push(s);
    }
    return { end: s, trace };
  };

  test('nobody respawns in the water; deep water floats the body at the swimming level', () => {
    const ground = islandGround;
    const out = { ...forwardX, yaw: -Math.PI / 4, forward: -1 };
    const { end, trace } = run(spawnAt(ground, -48, 63), out, ground, 10);
    expect(trace.every((s) => s.mode.kind !== 'respawning')).toBe(true);
    expect(ground.isWater(end.position.x, end.position.z)).toBe(true);
    expect(ground.heightAt(end.position.x, end.position.z)).toBeLessThan(SWIM_FLOOR);
    expect(end.position.y).toBe(SWIM_FLOOR);
    expect(isSwimming(ground, 'open', end.position.x, end.position.z)).toBe(true);
    expect(isSwimming(ground, 'closed', end.position.x, end.position.z)).toBe(false);
  });

  test('a swimmer is slower than a walker and cannot jump', () => {
    const deep = stubGround(() => -3, { water: () => true });
    const start = spawnAt(deep, 0, 0);
    const { end, trace } = run({ ...start, position: { ...start.position, y: SWIM_FLOOR } }, { ...forwardX, jump: true }, deep, 1);
    expect(planar(start, end)).toBeGreaterThan(WALK_SPEED * 0.5);
    expect(planar(start, end)).toBeLessThan(WALK_SPEED * 0.8);
    expect(trace.every((s) => s.mode.kind === 'grounded' && s.position.y === SWIM_FLOOR)).toBe(true);
  });

  test.each(HORIZON_ISLANDS.map((i) => [i.name, i] as const))('%s: a swimmer reaches its shore and walks up to the peak', (_, island) => {
    const ground = islandGround;
    // Start in open water outside the island and head for its centre.
    const dir = Math.hypot(island.x, island.z);
    const sx = island.x - (island.x / dir) * (island.r + 6);
    const sz = island.z - (island.z / dir) * (island.r + 6);
    expect(ground.heightAt(sx, sz)).toBeLessThan(SWIM_FLOOR);
    const toward = { ...forwardX, yaw: yawToward(island.x - sx, island.z - sz) };
    let s: PlayerState = { position: { x: sx, y: SWIM_FLOOR, z: sz }, mode: { kind: 'grounded' } };
    let best = Infinity;
    for (let i = 0; i < 60 * 20 && best > 4; i++) {
      s = step(s, toward, ground, 1 / 60, 'open', null);
      best = Math.min(best, Math.hypot(s.position.x - island.x, s.position.z - island.z));
    }
    expect(best).toBeLessThanOrEqual(4.5);
    expect(ground.isWater(s.position.x, s.position.z)).toBe(false);
    expect(s.position.y).toBeGreaterThan(island.peak - 2);
  });

  test('past the true world edge the player is sent back to the trail', () => {
    const ground = islandGround;
    const edge = { ...forwardX, yaw: yawToward(1, 0) };
    let s: PlayerState = { position: { x: WORLD_EDGE - 2, y: SWIM_FLOOR, z: 0 }, mode: { kind: 'grounded' } };
    for (let i = 0; i < 60 && s.mode.kind !== 'respawning'; i++) s = step(s, edge, ground, 1 / 60, 'open', null);
    expect(s.mode.kind).toBe('respawning');
    while (s.mode.kind === 'respawning') s = step(s, edge, ground, 1 / 60, 'open', null);
    expect(Math.hypot(s.position.x, s.position.z)).toBeLessThan(120);
    expect(ground.isWater(s.position.x, s.position.z)).toBe(false);
  });

  test('feet below the sea floor respawn, open sea or not', () => {
    for (const sea of ['open', 'closed'] as const) {
      const sunk: PlayerState = { position: { x: 0, y: islandGround.heightAt(0, 0) - 5, z: 0 }, mode: { kind: 'airborne', vy: 0 } };
      expect(step(sunk, { ...forwardX, forward: 0 }, islandGround, 1 / 60, sea, null).mode.kind).toBe('respawning');
    }
  });
});

describe('the whirlpool', () => {
  const pool = { x: 0, z: 0, radius: 7, core: 1.6 };
  const deep = stubGround(() => -3, { water: () => true });
  const swimmerAt = (x: number, z: number): PlayerState => ({ position: { x, y: SWIM_FLOOR, z }, mode: { kind: 'grounded' } });
  const toCentre = (x: number, z: number): PlayerInput => ({ ...forwardX, yaw: yawToward(-x, -z) });
  const idle: PlayerInput = { ...forwardX, forward: 0 };

  test('swimming into it pulls the swimmer in, spins them down and ends in a dive', () => {
    let s = swimmerAt(6.5, 0);
    const radii: number[] = [];
    for (let i = 0; i < 600 && s.mode.kind !== 'diving'; i++) {
      s = step(s, toCentre(s.position.x, s.position.z), deep, 1 / 60, 'open', pool);
      radii.push(Math.hypot(s.position.x, s.position.z));
    }
    expect(s.mode.kind).toBe('diving');
    // Faster than the swimmer's own stroke: the pull adds to it.
    expect(radii.length / 60).toBeLessThan((6.5 - 1.6) / (WALK_SPEED * 0.65));
    const ys: number[] = [];
    for (let i = 0; i < 600 && !hasDived(s.mode); i++) {
      s = step(s, idle, deep, 1 / 60, 'open', pool);
      ys.push(s.position.y);
    }
    expect(ys.length / 60).toBeCloseTo(DIVE_TIME, 1);
    expect(Math.hypot(s.position.x, s.position.z)).toBeLessThan(0.01);
    expect(ys.at(-1)!).toBeLessThan(SWIM_FLOOR - 2);
    expect(fadeAlpha(s.mode)).toBe(1);
    // The dive stays done: further steps change nothing and never respawn.
    expect(step(s, forwardX, deep, 0.25, 'open', pool)).toEqual(s);
  });

  test('a swimmer adrift inside it, or swimming away, is eased out and never dives', () => {
    for (const input of [idle, { ...forwardX, yaw: yawToward(1, 0) }]) {
      let s = swimmerAt(1.7, 0);
      for (let i = 0; i < 600; i++) s = step(s, input, deep, 1 / 60, 'open', pool);
      expect(s.mode.kind).toBe('grounded');
      expect(Math.hypot(s.position.x, s.position.z)).toBeGreaterThanOrEqual(pool.radius);
    }
  });

  test('a body thrown over it is blown back out and lands outside the core', () => {
    let s: PlayerState = { position: { x: 3, y: 4, z: 0 }, mode: { kind: 'airborne', vy: 0 } };
    const knocked = { ...forwardX, yaw: yawToward(-1, 0) };
    const xs: number[] = [];
    for (let i = 0; i < 600 && s.mode.kind === 'airborne'; i++) {
      s = step(s, knocked, deep, 1 / 60, 'open', pool);
      xs.push(s.position.x);
    }
    expect(s.mode.kind).toBe('grounded');
    expect(xs.at(-1)! - 3).toBeGreaterThan(AIR_PUSH * 0.1);
    expect(Math.hypot(s.position.x, s.position.z)).toBeGreaterThan(pool.core);
  });

  test('a closed sea has no whirlpool: swimming there is the usual respawn', () => {
    const wet = stubGround(() => -3, { water: () => true, trail: [{ x: 20, z: 0 }] });
    let s = spawnAt(wet, 2, 0);
    s = step(s, toCentre(2, 0), wet, 1 / 60, 'closed', pool);
    expect(s.mode.kind).toBe('respawning');
  });
});
