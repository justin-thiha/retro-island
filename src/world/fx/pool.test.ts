import { BoxGeometry, Matrix4, MeshBasicMaterial, Quaternion, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { NO_INK } from '../look/InkHull';
import { bounceOf, createPool, positionAt, shrink, velocityAt, type Particle, type Turn } from './pool';

const pool = (max: number, layer: 'ink' | 'noInk' = 'ink') => createPool({ max, geometry: new BoxGeometry(), material: new MeshBasicMaterial(), layer });

/** Every instance's place and size, as drawn. */
function drawn({ mesh }: ReturnType<typeof pool>) {
  const m = new Matrix4();
  return Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, m);
    return { x: m.elements[12]!, y: m.elements[13]!, size: m.elements[0]! };
  });
}

describe('slots', () => {
  test('a pool never grows: it takes what fits and drops the rest', () => {
    const p = pool(4);
    const taken: number[] = [];
    p.spawn(3, (_, i) => taken.push(i));
    p.spawn(3, (_, i) => taken.push(i));
    p.spawn(1, (_, i) => taken.push(i));
    expect(taken).toEqual([0, 1, 2, 0]);
    expect([p.live, p.mesh.count]).toEqual([4, 4]);
  });

  test('a live slot is never handed out again, and the lowest free one goes first', () => {
    const p = pool(4);
    p.spawn(4, (q, i) => {
      q.position.x = i;
      q.life = i === 1 || i === 2 ? 0.1 : 10;
    });
    p.step(0.5);
    expect(p.live).toBe(2);
    p.spawn(1, (q) => {
      q.position.x = 9;
      q.life = 10;
    });
    p.step(0.5);
    expect(drawn(p).map((d) => (d.size > 0 ? d.x : null))).toEqual([0, 9, null, 3]);
  });

  test('a cleared pool has every slot back', () => {
    const p = pool(3);
    p.spawn(3, () => {});
    p.clear();
    p.spawn(3, () => {});
    expect(p.live).toBe(3);
  });

  test('a new particle keeps nothing of the one before it', () => {
    const p = pool(1);
    p.spawn(1, (q) => {
      Object.assign(q, { size: 5, life: 0.1, delay: 0.1, gravity: 9, drag: 3, floor: 2 });
      q.position.set(1, 2, 3);
      q.velocity.set(1, 2, 3);
      q.colour.set('red');
      q.up.set(1, 0, 0);
    });
    p.step(1);
    p.spawn(1, (q) => {
      expect(q).toMatchObject({ size: 1, life: 1, delay: 0, gravity: 0, drag: 0, floor: -Infinity });
      expect([q.position.toArray(), q.velocity.toArray(), q.colour.toArray(), q.up.toArray()]).toEqual([[0, 0, 0], [0, 0, 0], [1, 1, 1], [0, 1, 0]]);
    });
  });
});

describe('drawing', () => {
  test('an idle pool is not drawn, before its first burst, once its last particle dies or after a clear', () => {
    const p = pool(8);
    expect(p.mesh.visible).toBe(false);
    p.spawn(2, () => {});
    expect(p.mesh.visible).toBe(true);
    p.step(0.5);
    p.step(0.6);
    expect([p.live, p.mesh.visible, p.mesh.count]).toEqual([0, false, 0]);
    p.spawn(2, () => {});
    p.clear();
    expect([p.live, p.mesh.visible, p.mesh.count]).toEqual([0, false, 0]);
  });

  test('a primed pool is drawn for one frame, with no size, and a burst under way is left alone', () => {
    const p = pool(8);
    p.prime();
    expect([p.mesh.visible, drawn(p).map((d) => d.size)]).toEqual([true, [0]]);
    p.step(0.1);
    expect([p.mesh.visible, p.mesh.count]).toEqual([false, 0]);
    p.spawn(3, () => {});
    p.prime();
    expect(p.mesh.count).toBe(3);
  });

  test('the draw covers up to the highest live slot and no further', () => {
    const p = pool(8);
    p.spawn(5, (q, i) => (q.life = i < 2 ? 10 : 0.1));
    p.step(0.5);
    expect(p.mesh.count).toBe(2);
  });

  test('a burst sends its colours and places to the GPU, and each step its places', () => {
    const p = pool(2);
    const { instanceColor, instanceMatrix } = p.mesh;
    const sent = () => [instanceColor!.version, instanceMatrix.version];
    const start = sent();
    p.spawn(2, (q, i) => q.colour.setRGB(i, 0, 1));
    const burst = sent();
    p.step(0.1);
    const step = sent();
    expect([...instanceColor!.array]).toEqual([0, 0, 1, 1, 0, 1]);
    expect([burst[0]! > start[0]!, burst[1]! > start[1]!, step[1]! > burst[1]!]).toEqual([true, true, true]);
  });

  test('a particle waits out its delay at no size', () => {
    const p = pool(1);
    p.spawn(1, (q) => (q.delay = 0.5));
    expect(drawn(p)[0]!.size).toBe(0);
    p.step(0.4);
    expect(drawn(p)[0]!.size).toBe(0);
    p.step(0.4);
    expect(drawn(p)[0]!.size).toBeCloseTo(shrink(0.3));
  });

  test('ink is by layer, and nothing casts a shadow', () => {
    const [ink, plain] = [pool(1).mesh, pool(1, 'noInk').mesh];
    expect([ink.layers.isEnabled(0), ink.layers.isEnabled(NO_INK), plain.layers.isEnabled(0), plain.layers.isEnabled(NO_INK)]).toEqual([true, false, false, true]);
    expect([ink.castShadow, plain.castShadow]).toEqual([false, false]);
  });
});

test('a particle grows over the first 0.18 of its life, holds, and shrinks to nothing from half way', () => {
  expect([0, 0.09, 0.18, 0.5, 0.75, 1].map(shrink)).toEqual([0, 0.875, 1, 1, 0.75, 0]);
});

/** The same rules walked in tiny steps, which needs no closed form to be right. */
function walked(p: Particle, age: number): Vector3 {
  const at = p.position.clone();
  const v = p.velocity.clone();
  const dt = 1e-5;
  let bounces = 0;
  for (let t = 0; t < age; t += dt) {
    v.addScaledVector(v, -p.drag * dt);
    v.y -= p.gravity * dt;
    at.addScaledVector(v, dt);
    if (at.y >= p.floor || v.y >= 0) continue;
    at.y = p.floor;
    if (bounces++) return at;
    v.set(v.x * 0.5, -v.y * 0.35, v.z * 0.5);
  }
  return at;
}

describe('turning and fading', () => {
  const turning = (turn: Turn, fades = false) => createPool({ max: 1, geometry: new BoxGeometry(), material: new MeshBasicMaterial(), layer: 'noInk', turn, fades });
  /** The instance's own x and z directions with their lengths. */
  const axes = ({ mesh }: ReturnType<typeof turning>) => {
    const m = new Matrix4();
    mesh.getMatrixAt(0, m);
    return [0, 2].map((i) => new Vector3().setFromMatrixColumn(m, i));
  };
  const camera = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);

  test('a facing particle turns its front to the camera', () => {
    const p = turning('face');
    p.spawn(1, (q) => (q.dissolve = 'hold'));
    p.step(0.1, camera);
    expect(axes(p)[1]!.distanceTo(new Vector3(1, 0, 0))).toBeLessThan(1e-6);
  });

  test('a streak points the way it flies on the screen, 1 + 0.643 of its speed long and never past 4.5', () => {
    const p = turning('streak');
    const flown = (vx: number, vy: number, vz: number) => {
      p.clear();
      p.spawn(1, (q) => {
        q.dissolve = 'hold';
        q.velocity.set(vx, vy, vz);
      });
      p.step(0.1, camera);
      return axes(p)[0]!;
    };
    expect(flown(0, 2, 0).distanceTo(new Vector3(0, 1 + 2 * 0.643, 0))).toBeLessThan(1e-6);
    expect(flown(0, 0, -2).distanceTo(new Vector3(0, 0, -1 - 2 * 0.643))).toBeLessThan(1e-6);
    expect(flown(0, 40, 0).length()).toBeCloseTo(4.5);
    expect(flown(9, 0, 0).length(), 'straight at the camera').toBeCloseTo(1);
  });

  test('a star faces the camera, turning and twinkling', () => {
    const p = turning('twinkle');
    p.spawn(1, (q) => Object.assign(q, { dissolve: 'hold', spin: 1 }));
    p.step(0.1, camera);
    const [x, z] = axes(p);
    expect(z!.normalize().distanceTo(new Vector3(1, 0, 0))).toBeLessThan(1e-6);
    p.step(0.2, camera);
    const [later] = axes(p);
    expect(later!.angleTo(x!)).toBeCloseTo(0.4);
    expect(x!.length()).toBeCloseTo(1 + 0.22 * Math.sin(1.54));
    expect(later!.length()).toBeCloseTo(1 + 0.22 * Math.sin(4.62));
  });

  test('a ring lies on the slope it is on, grows all its life and fades in three steps', () => {
    const p = turning('lie', true);
    const up = new Vector3(0.3, 1, 0).normalize();
    p.spawn(1, (q) => {
      q.up.copy(up);
      q.dissolve = 'spread';
    });
    const [sizes, alphas]: [number[], number[]] = [[], []];
    const m = new Matrix4();
    for (let i = 0; i < 9; i++) {
      p.step(0.1, camera);
      p.mesh.getMatrixAt(0, m);
      sizes.push(m.getMaxScaleOnAxis());
      alphas.push(Math.round(p.mesh.geometry.getAttribute('instanceAlpha').getX(0) * 100) / 100);
    }
    expect(new Vector3().setFromMatrixColumn(m, 1).normalize().distanceTo(up)).toBeLessThan(1e-6);
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
    expect([...new Set(alphas)]).toEqual([0.95, 0.6, 0.3]);
  });

  test('a puff keeps a third of itself out of the ground, on its own floor', () => {
    const p = createPool({ max: 1, geometry: new BoxGeometry(), material: new MeshBasicMaterial(), layer: 'ink', clears: true });
    p.spawn(1, (q) => {
      Object.assign(q, { dissolve: 'hold', size: 2, floor: 5 });
      q.position.y = 5;
    });
    p.step(0.1);
    expect(drawn(p)[0]!.y).toBeCloseTo(5.7);
  });

  test('a flake keeps turning over', () => {
    const p = turning('flutter');
    p.spawn(1, (q) => (q.dissolve = 'hold'));
    p.step(0.1);
    const [before] = axes(p).slice(1);
    p.step(0.2);
    expect(axes(p)[1]!.angleTo(before!)).toBeGreaterThan(0.5);
  });

  test('a dead slot draws nothing, whichever way it was turned', () => {
    const p = createPool({ max: 2, geometry: new BoxGeometry(), material: new MeshBasicMaterial(), layer: 'noInk', turn: 'face' });
    p.spawn(2, (q, i) => (q.life = i === 0 ? 0.2 : 9));
    p.step(0.15, camera);
    p.step(0.15, camera);
    expect(axes(p).map((a) => a.length())).toEqual([0, 0]);
  });

  test('steps fade in three, growing from half size', () => {
    const p = turning('none', true);
    const seen: number[][] = [];
    p.spawn(1, (q) => (q.dissolve = 'steps'));
    for (const dt of [0.001, 0.299, 0.2, 0.3]) {
      p.step(dt);
      seen.push([p.mesh.geometry.getAttribute('instanceAlpha').getX(0), axes(p)[0]!.length()]);
    }
    expect(seen.map(([alpha]) => Math.round(alpha! * 100))).toEqual([90, 90, 55, 25]);
    expect(seen[0]![1]).toBeCloseTo(0.51, 1);
    expect(seen.slice(1).map(([, size]) => size)).toEqual([1, 1, 1]);
  });

  test('a swirling particle wanders further as it ages, within its swirl', () => {
    const p = pool(1);
    p.spawn(1, (q) => Object.assign(q, { swirl: 0.3, life: 10 }));
    const far = [0.3, 4, 5].map((dt) => {
      p.step(dt);
      return Math.abs(drawn(p)[0]!.x);
    });
    expect(Math.max(...far)).toBeLessThanOrEqual(0.3);
    expect(Math.max(...far.slice(1))).toBeGreaterThan(far[0]!);
  });
});

test('its speed is the slope of its path, before and after the bounce, and none once it lies still', () => {
  const p: Particle = { ...createdParticle(), drag: 0.56, gravity: 4.9, floor: 0.02, life: 3 };
  p.position.set(0.1, 0.4, 0);
  p.velocity.set(1.2, 2, -0.6);
  const bounce = bounceOf(p, { hit: 0, rest: 0, from: new Vector3(), velocity: new Vector3() });
  const at = (age: number) => positionAt(p, bounce, age, new Vector3());
  for (const age of [0.1, 0.6, bounce.hit + 0.1]) {
    const slope = at(age + 1e-4).sub(at(age - 1e-4)).divideScalar(2e-4);
    expect(velocityAt(p, bounce, age, new Vector3()).distanceTo(slope)).toBeLessThan(1e-2);
  }
  expect(velocityAt(p, bounce, bounce.rest + 0.01, new Vector3()).length()).toBe(0);
});

test.each([
  ['drifting up against the drag', { drag: 3.85, gravity: -0.39, floor: 0.02 }],
  ['landing, bouncing once and lying still', { drag: 0.56, gravity: 4.9, floor: 0.02 }],
  ['the same with no drag', { drag: 0, gravity: 9.8, floor: 0.02 }],
  ['falling with no floor', { drag: 1.68, gravity: 3.18, floor: -Infinity }],
])('its place follows its age: %s', (_, rules) => {
  const p: Particle = { ...createdParticle(), ...rules, life: 3 };
  p.position.set(0.1, 0.4, 0);
  p.velocity.set(1.2, 2, -0.6);
  const bounce = bounceOf(p, { hit: 0, rest: 0, from: new Vector3(), velocity: new Vector3() });
  for (const age of [0, 0.2, 0.5, 0.9, 1.4, 2.8]) expect(positionAt(p, bounce, age, new Vector3()).distanceTo(walked(p, age))).toBeLessThan(2e-3);
});

function createdParticle(): Particle {
  let made: Particle | undefined;
  pool(1).spawn(1, (p) => (made = p));
  return made!;
}
