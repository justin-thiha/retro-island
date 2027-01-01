import { BoxGeometry, Matrix4, MeshBasicMaterial } from 'three';
import { describe, expect, test } from 'vitest';
import fx from '../../../art/motion/fx.json';
import { islandGround } from '../ground/island';
import { placePrintout, SHEET } from '../printout';
import { burst, layerShare, onGround, roleColour, type Layer, type Source } from './burst';
import { flashes } from './Particles';
import { createPool, type Particle } from './pool';
import { shellSources } from './shows';

const { confetti, campfireSparks, fireworks } = fx.effects;
const HERE: Source = { x: 0, z: 0, ground: 0 };

/** Every particle a burst starts, copied as it was set up. */
function started(layer: Layer, sources: readonly Source[] = [HERE], share = 1, options: Parameters<typeof burst>[4] = {}) {
  const out: Particle[] = [];
  const real = createPool({ max: layer.count, geometry: new BoxGeometry(), material: new MeshBasicMaterial(), layer: 'noInk' });
  burst(
    {
      ...real,
      spawn: (n, init) =>
        real.spawn(n, (p, i) => {
          init(p, i);
          out.push({ ...p, position: p.position.clone(), velocity: p.velocity.clone(), colour: p.colour.clone(), up: p.up.clone() });
        }),
    },
    layer,
    sources,
    share,
    options,
  );
  return out;
}

test('High flies every particle, Medium half and no soft one, Low and reduced motion none', () => {
  const { sparks, cores } = campfireSparks.layers;
  const flown = (layer: Layer) => (['high', 'medium', 'low'] as const).map((tier) => started(layer, [HERE], layerShare(layer, tier, false)).length);
  expect(flown(confetti.layers.flakes)).toEqual([90, 45, 0]);
  expect(flown(sparks)).toEqual([44, 22, 0]);
  expect(flown(cores)).toEqual([14, 0, 0]);
  expect(flown(fireworks.layers.flash)).toEqual([3, 0, 0]);
  for (const tier of ['high', 'medium', 'low'] as const) expect(layerShare(sparks, tier, true)).toBe(0);
});

test('the same burst is the same for everyone, and another layer of the effect is not a copy of it', () => {
  const layer = campfireSparks.layers.sparks;
  expect(started(layer)).toEqual(started(layer));
  expect(started(layer, [HERE], 1, { nth: 1 })[0]!.velocity).not.toEqual(started(layer)[0]!.velocity);
});

test('particles stay in the ranges the layer sets', () => {
  const layer = campfireSparks.layers.sparks;
  for (const p of started(layer, [{ x: 5, z: -3, ground: 10, lift: 1, delayMs: 200 }])) {
    const speed = p.velocity.length();
    expect(speed).toBeGreaterThanOrEqual(layer.speed[0]! - 1e-9);
    expect(speed).toBeLessThanOrEqual(layer.speed[1]! + 1e-9);
    expect(p.velocity.y / speed).toBeGreaterThanOrEqual(Math.cos((layer.emit.cone * Math.PI) / 180) - 1e-9);
    expect(Math.abs(p.life - 1.5)).toBeLessThanOrEqual(1.5 * layer.lifeVar);
    expect(p.delay).toBeGreaterThanOrEqual(0.2);
    expect(p.delay).toBeLessThanOrEqual(0.2 + layer.staggerMs / 1000);
    expect(p.position.y).toBeCloseTo(10 + layer.emit.y + 1);
    expect(Math.hypot(p.position.x - 5, p.position.z + 3)).toBeLessThanOrEqual(layer.emit.radius);
    expect([p.floor, p.swirl]).toEqual([10.02, layer.swirl]);
  }
});

test('a landing keeps to the ground it is on, and a post spreads its dust along itself', () => {
  const at = onGround((x, z) => 3 + x * 0.25 - z * 0.5, 2, 1);
  expect(at.ground).toBeCloseTo(3);
  expect([at.slope!.x, at.slope!.z].map((n) => Math.round(n * 1000) / 1000)).toEqual([0.25, -0.5]);
  const along = { x: 0.6, z: 0.8 };
  for (const layer of Object.values(fx.effects.impactSignpost.layers)) {
    const flown = started(layer, [{ ...at, along }]);
    const reach = flown.map((p) => (p.position.x - 2) * along.x + (p.position.z - 1) * along.z);
    expect(Math.max(...reach) - Math.min(...reach)).toBeGreaterThan(0.5);
    for (const [i, p] of flown.entries()) {
      expect(reach[i]).toBeGreaterThan(0);
      expect(reach[i]).toBeLessThan(2.6);
      const ground = 3 + (p.position.x - 2) * 0.25 - (p.position.z - 1) * 0.5;
      expect(p.floor).toBeCloseTo(ground + 0.02);
      expect(p.position.y).toBeCloseTo(ground + layer.emit.y);
      expect(p.up.y).toBeCloseTo(1 / Math.hypot(0.25, 1, 0.5));
    }
  }
});

test('landing dust leaves evenly all the way round, however few there are', () => {
  const { dust } = fx.effects.impactPlayer.layers;
  for (const share of [1, 0.5]) {
    const turns = started(dust, [HERE], share).map((p) => Math.atan2(p.velocity.z, p.velocity.x)).sort((a, b) => a - b);
    const gaps = turns.map((a, i) => (turns[(i + 1) % turns.length]! - a + 2 * Math.PI) % (2 * Math.PI));
    expect(Math.max(...gaps)).toBeLessThan((2 * Math.PI * 1.75) / turns.length);
  }
});

test('confetti is shared out over however many columns there are', () => {
  for (const columns of [3, 5]) {
    const tops = Array.from({ length: columns }, (_, i) => ({ x: i * 10, z: 0, ground: 0 }));
    const flown = started(confetti.layers.flakes, tops);
    expect(flown).toHaveLength(90);
    for (const { x } of tops) expect(flown.filter((p) => Math.abs(p.position.x - x) < 1)).toHaveLength(90 / columns);
  }
});

describe('fireworks', () => {
  const sources = shellSources(islandGround);

  test('three shells, each a round burst in its own colour once its rocket is up', () => {
    const flown = started(fireworks.layers.bursts, sources, 1, { colourPerSource: true });
    fireworks.layers.bursts.colours.forEach((role, k) => {
      const shell = flown.filter((_, i) => i % 3 === k);
      expect(shell).toHaveLength(40);
      for (const p of shell) {
        expect(p.colour).toEqual(roleColour(role));
        expect(p.delay).toBeCloseTo((k * 510 + 460) / 1000);
      }
      for (const axis of ['x', 'y', 'z'] as const) expect(Math.abs(shell.reduce((sum, p) => sum + p.velocity[axis], 0) / 40)).toBeLessThan(0.6);
    });
  });

  test('all of it is over within 3 seconds, with fewer than three flashes in any second', () => {
    const last = started(fireworks.layers.bursts, sources).map((p) => p.delay + p.life);
    expect(Math.max(...last)).toBeLessThan(3);
    const flashes = started(fireworks.layers.flash, sources, 1, { nth: 1 }).map((p) => p.delay);
    for (const t of flashes) expect(flashes.filter((f) => f >= t && f < t + 1).length).toBeLessThan(3);
  });

  /** When each flash is first drawn, with a frame every `frame` seconds from `offset` on. */
  function flashesDrawn(frame: number, offset: number, sinceLast = 2): number[] {
    flashes.clear();
    flashes.step(sinceLast);
    burst(flashes, fireworks.layers.flash, sources, 1, { nth: 1, colourPerSource: true });
    const m = new Matrix4();
    const seen = new Set<number>();
    const at: number[] = [];
    for (let t = offset, dt = offset; t < 3; t += frame, dt = frame) {
      flashes.step(dt);
      for (let i = 0; i < flashes.mesh.count; i++) {
        flashes.mesh.getMatrixAt(i, m);
        if (m.elements[0] === 0 || seen.has(i)) continue;
        seen.add(i);
        at.push(t);
      }
    }
    return at;
  }

  test('no frame rate brings three flashes into one second', () => {
    for (const fps of [60, 30, 24, 15, 10, 5, 4, 3, 2.4, 2])
      for (let k = 0; k < 10; k++) {
        const at = flashesDrawn(1 / fps, k / 10 / fps);
        for (const t of at) expect(at.filter((other) => other >= t && other < t + 1).length, `${fps} fps: ${at}`).toBeLessThan(3);
      }
  });

  test('a finish straight after another counts the flashes before it', () => {
    flashesDrawn(1 / 60, 0);
    burst(flashes, fireworks.layers.flash, [{ ...HERE }], 1, { nth: 1 });
    flashes.step(0.01);
    expect(flashes.live).toBe(2);
    expect(flashesDrawn(1 / 60, 0, 0)).toHaveLength(1);
  });

  test('at 60 frames a second all three flash', () => {
    expect(flashesDrawn(1 / 60, 0)).toHaveLength(3);
  });

  test('every shell bursts behind the printed sheet, so none crosses the notes', () => {
    const sheet = placePrintout(islandGround);
    for (const s of sources) {
      const ahead = (s.x - sheet.x) * Math.sin(sheet.yaw) + (s.z - sheet.z) * Math.cos(sheet.yaw);
      expect(ahead).toBeLessThan(0);
    }
    const across = sources.slice(0, 2).map((s) => (s.x - sheet.x) * Math.cos(sheet.yaw) - (s.z - sheet.z) * Math.sin(sheet.yaw));
    for (const x of across) expect(Math.abs(x)).toBeGreaterThan(SHEET.width / 2);
  });
});

test('a pool drawn from by a burst poses every particle it holds', () => {
  const pool = createPool({ max: 90, geometry: new BoxGeometry(), material: new MeshBasicMaterial(), layer: 'noInk', turn: 'flutter' });
  burst(pool, confetti.layers.flakes, [HERE], 1);
  pool.step(0.5);
  const m = new Matrix4();
  const up = Array.from({ length: 90 }, (_, i) => (pool.mesh.getMatrixAt(i, m), m.elements[13]!));
  expect(Math.min(...up)).toBeGreaterThan(confetti.layers.flakes.emit.y);
});
