import { expect, test } from 'vitest';
import { REACTIONS } from '../toys/reactions';
import { CENTRE, movePointer, pickAt, ringPoint } from './wheelPointer';

test.each(REACTIONS)('pointing at %s picks it', (reaction) => {
  const { x, y } = ringPoint(reaction);
  expect(pickAt({ x, y })).toBe(reaction);
  expect(pickAt({ x: x / 2, y: y / 2 })).toBe(reaction);
});

test('the first is at the top and they go clockwise', () => {
  expect(pickAt({ x: 0, y: -50 })).toBe('wave');
  expect(pickAt({ x: 50, y: -30 })).toBe('clap');
  expect(pickAt({ x: 0, y: 50 })).toBe('laugh');
  expect(pickAt({ x: -50, y: -30 })).toBe('heart');
});

test('a nudge from the centre picks nothing', () => {
  expect(pickAt(CENTRE)).toBeNull();
  expect(pickAt(movePointer(CENTRE, 5, -5))).toBeNull();
});

test('a long sweep one way does not have to be undone before the other side is picked', () => {
  const far = movePointer(CENTRE, 0, -5000);
  expect(pickAt(far)).toBe('wave');
  expect(pickAt(movePointer(far, 0, 150))).toBe('laugh');
});
