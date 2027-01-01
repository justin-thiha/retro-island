import { afterEach, describe, expect, test } from 'vitest';
import { lookBy } from '../world/camera/firstPerson';
import { holdJump, releaseTouch, takeJump } from './gameInput';
import { JOYSTICK, lookDelta, pinchRatio, placeOf, placeStyle, STILL_STICK, stickFrom } from './touch';

describe('the joystick', () => {
  const at = (x: number, y: number) => stickFrom({ x: 100, y: 100 }, { x: 100 + x * 64, y: 100 + y * 64 }, 64, 0.12, 0.9);

  test('rests at its centre and inside the dead zone', () => {
    expect(at(0, 0)).toBe(STILL_STICK);
    expect(at(0.08, -0.08)).toBe(STILL_STICK);
  });

  test('walks past the dead zone, runs from runAt, and stops at its edge', () => {
    expect(at(0.5, 0)).toEqual({ x: 0.5, y: 0, run: false });
    expect(at(0, -0.89).run).toBe(false);
    expect(at(0, -0.95)).toMatchObject({ run: true });
    const beyond = at(3, 4);
    expect(beyond.run).toBe(true);
    expect(beyond.x).toBeCloseTo(0.6);
    expect(beyond.y).toBeCloseTo(0.8);
  });

  test('its circle is as wide as it is drawn', () => {
    expect(JOYSTICK.radius * 2).toBe(placeOf('portrait', 'joystick').size);
  });
});

test('a drag turns the view as far as the same mouse movement, times the layout sensitivity', () => {
  const look = { yaw: 0, pitch: 0 };
  const { x, y } = lookDelta({ x: 50, y: 60 }, { x: 80, y: 40 }, 2);
  expect(lookBy(look, x, y, 1)).toEqual(lookBy(look, 30, -20, 2));
});

test('spreading two fingers brings the camera closer, and touching fingers never divide by nothing', () => {
  const o = { x: 0, y: 0 };
  expect(pinchRatio([o, { x: 100, y: 0 }], [o, { x: 200, y: 0 }])).toBe(0.5);
  expect(pinchRatio([o, { x: 100, y: 0 }], [o, o])).toBe(100);
});

test('a control keeps to its corner of the safe area, and a bottom one clears a facilitator line', () => {
  expect(placeStyle({ anchor: 'top-right', size: 48, offset: [8, 64] })).toEqual({
    right: 'calc(env(safe-area-inset-right) + 8px)',
    top: 'calc(env(safe-area-inset-top) + 64px)',
  });
  expect(placeStyle({ anchor: 'bottom-left', size: 128, offset: [20, 20] }).bottom).toContain('--command-bar-h');
});

describe('jump', () => {
  afterEach(releaseTouch);

  test('a tap shorter than a frame jumps once', () => {
    holdJump(true);
    holdJump(false);
    expect([takeJump(), takeJump()]).toEqual([true, false]);
  });

  test('held, it keeps jumping until it is let go', () => {
    holdJump(true);
    expect([takeJump(), takeJump()]).toEqual([true, true]);
    releaseTouch();
    expect(takeJump()).toBe(false);
  });
});
