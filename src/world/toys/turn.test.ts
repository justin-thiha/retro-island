import { describe, expect, test } from 'vitest';
import { Vector3, type Quaternion } from 'three';
import { arcPoint, type Throw } from '../../toys/arc';
import { paperPlane } from '../look/throwables';
import { ballAtRest, ballInAir, facing, GROUND_LIFT, planeInAir, planeOnGround } from './turn';

const t: Throw = { from: { x: 0, y: 2, z: 0 }, v: { x: 6, y: 5, z: -8 } };
const nose = (q: Quaternion) => new Vector3(0, 0, 1).applyQuaternion(q);

test('a facing points the nose the way the holder looks', () => {
  const n = nose(facing(0.7));
  expect(n.x).toBeCloseTo(Math.sin(0.7));
  expect(n.y).toBeCloseTo(0);
  expect(n.z).toBeCloseTo(Math.cos(0.7));
});

describe('a thrown plane', () => {
  test('points its nose along its path, up on the way out and down on the way in', () => {
    for (const ms of [0, 200, 600]) {
      const a = arcPoint(t, ms - 1), b = arcPoint(t, ms + 1);
      const along = new Vector3(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
      expect(nose(planeInAir(t, ms)).distanceTo(along)).toBeLessThan(0.01);
    }
  });

  test('lies on the ground facing the way it was thrown: nothing sinks in and the keel touches', () => {
    const q = planeOnGround(t);
    const n = nose(q);
    expect(Math.atan2(n.x, n.z)).toBeCloseTo(Math.atan2(t.v.x, t.v.z));
    const position = paperPlane().getAttribute('position');
    let low = Infinity;
    for (let i = 0; i < position.count; i++) low = Math.min(low, new Vector3().fromBufferAttribute(position, i).applyQuaternion(q).y + GROUND_LIFT.plane);
    expect(low).toBeGreaterThan(-0.02);
    expect(low).toBeLessThan(0.02);
  });
});

test('a thrown ball rolls forwards from its resting turn', () => {
  expect(ballInAir(t, 0).angleTo(ballAtRest())).toBeCloseTo(0);
  const top = new Vector3(0, 1, 0).applyQuaternion(ballInAir(t, 100).multiply(ballAtRest().invert()));
  expect(top.x * t.v.x + top.z * t.v.z).toBeGreaterThan(0);
});
