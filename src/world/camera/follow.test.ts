import { describe, expect, test } from 'vitest';
import type { PlayerId } from '../../retro/types';
import { islandGround } from '../ground/island';
import { STOPS } from '../ground/stops';
import { CRYSTAL } from '../stations/station';
import type { Vec3 } from '../vec3';
import { behind, facilitatorStop, followable, followOrbit, jumped } from './follow';
import { along, headOf, isBlocked, liftClear, orbitDirection, startRig, stepRig, type Orbit } from './rig';

const DT = 1 / 60;
const at = (x: number, z: number): Vec3 => ({ x, y: islandGround.heightAt(x, z), z });

/** Follows a body standing still until the view settles. */
function settled(orbit: Orbit, feet: Vec3, ry: number, mode: 'first' | 'orbit') {
  let rig = startRig(orbit, feet, islandGround);
  let camera = rig.target;
  for (let t = 0; t < 4; t += DT) {
    ({ rig, camera } = stepRig({ ...rig, orbit: followOrbit(rig.orbit, ry, mode, DT) }, feet, islandGround, DT));
  }
  return { rig, camera };
}

describe('the followed view', () => {
  const feet = at(STOPS.meadow.x, STOPS.meadow.z);

  test.each([0, 1, 2.5, -2.5, Math.PI])('first person ends up behind and above the head, looking where a body at ry %f looks', (ry) => {
    const { rig, camera } = settled(behind(ry + 2), feet, ry, 'first');
    const head = headOf(feet);
    const look = { x: head.x - camera.x, z: head.z - camera.z };
    const len = Math.hypot(look.x, look.z);
    expect(look.x / len).toBeCloseTo(Math.sin(ry), 2);
    expect(look.z / len).toBeCloseTo(Math.cos(ry), 2);
    expect(camera.y).toBeGreaterThan(head.y);
    expect(rig.target.x).toBeCloseTo(head.x, 3);
  });

  test('first person turns the short way round', () => {
    const from = behind(3);
    expect(followOrbit(from, -3, 'first', DT).yaw).toBeGreaterThan(from.yaw);
  });

  test("orbit keeps the player's own angle and zoom, on the facilitator's head", () => {
    const own: Orbit = { yaw: 0.7, pitch: 0.5, distance: 11 };
    const { rig } = settled(own, feet, 2, 'orbit');
    expect(rig.orbit).toEqual(own);
    expect(rig.target.x).toBeCloseTo(headOf(feet).x, 3);
    expect(rig.target.z).toBeCloseTo(headOf(feet).z, 3);
  });

  test('a walk is trailed and a teleport is not', () => {
    const rig = startRig(behind(0), feet, islandGround);
    expect(jumped(rig, at(feet.x + 3, feet.z))).toBe(false);
    expect(jumped(rig, at(STOPS.fire.x, STOPS.fire.z))).toBe(true);
  });
});

test('a camera lifted clear is never blocked, wherever its line crosses the island', () => {
  const stops = Object.values(STOPS);
  for (const a of stops) {
    for (const b of stops) {
      const from = headOf(at(a.x, a.z));
      const to = headOf(at(b.x, b.z));
      for (let s = 0; s <= 1; s += 0.01) {
        const p = { x: from.x + (to.x - from.x) * s, y: from.y + (to.y - from.y) * s, z: from.z + (to.z - from.z) * s };
        const q = liftClear(islandGround, p);
        expect(isBlocked(islandGround, { ...q, y: q.y + 1e-6 })).toBe(false);
        expect(q.y).toBeGreaterThanOrEqual(p.y);
      }
    }
  }
  const open = along(headOf(at(STOPS.meadow.x, STOPS.meadow.z)), orbitDirection(behind(0)), 5);
  expect(liftClear(islandGround, open)).toEqual(open);
});

test('the stop is the station whose radius the facilitator stands in', () => {
  expect(facilitatorStop(STOPS.signs)).toBe('signs');
  expect(facilitatorStop(CRYSTAL.position)).toBe('crystal');
  expect(facilitatorStop({ x: 300, z: 300 })).toBeNull();
});

describe('who can be followed', () => {
  const [me, fac] = ['me', 'fac'] as PlayerId[] as [PlayerId, PlayerId];
  const view = (over: object) => ({
    you: { id: me },
    facilitator: fac,
    players: [
      { id: me, present: true },
      { id: fac, present: true },
    ],
    ...over,
  }) as unknown as Parameters<typeof followable>[0];

  test('the facilitator while they are here', () => expect(followable(view({}))).toBe(fac));
  test('nobody when there is no facilitator', () => expect(followable(view({ facilitator: null }))).toBeNull());
  test('never yourself', () => expect(followable(view({ facilitator: me }))).toBeNull());
  test('nobody once the facilitator has left', () => expect(followable(view({ players: [{ id: me, present: true }, { id: fac, present: false }] }))).toBeNull());
});
