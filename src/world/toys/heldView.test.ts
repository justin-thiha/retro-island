import { describe, expect, test } from 'vitest';
import { HOLD } from '../../toys/model';
import { heldViewPoint, thrownScale } from './heldView';

const AT = { x: 0.35, y: -0.35, z: -0.9 };

const close = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => {
  expect(a.x).toBeCloseTo(b.x);
  expect(a.y).toBeCloseTo(b.y);
  expect(a.z).toBeCloseTo(b.z);
};

describe('heldViewPoint', () => {
  test('sits ahead, to the right of and below the eye', () => {
    close(heldViewPoint({ x: 1, y: 2, z: 3 }, { x: 0, y: 0, z: -1 }, { x: 0, y: 1, z: 0 }, AT), { x: 1.35, y: 1.65, z: 2.1 });
  });

  test('turns with the camera', () => {
    close(heldViewPoint({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, AT), { x: 0.9, y: -0.35, z: 0.35 });
  });

  test('pitches with the camera', () => {
    close(heldViewPoint({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }, { x: 0, y: 0, z: -1 }, AT), { x: 0.35, y: -0.9, z: 0.35 });
  });
});

test('a thrown item grows from its size in the hand to its full size, and stays there', () => {
  expect(thrownScale('ball', 1, 0)).toBeCloseTo(HOLD.ball.scale);
  const early = thrownScale('ball', 1, 100);
  expect(early).toBeGreaterThan(HOLD.ball.scale);
  expect(early).toBeLessThan(1);
  expect(thrownScale('ball', 1, 5000)).toBe(1);
});
