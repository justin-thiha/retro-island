import { Color } from 'three';
import { describe, expect, test } from 'vitest';
import { heightAt } from '../ground/height';
import { STOPS } from '../ground/stops';
import { createSky, retroMinute, skyAt as skyInto } from './sky';

const skyAt = (minute: number) => skyInto(minute, createSky());

const hex = (c: Color) => `#${c.getHexString().toUpperCase()}`;
const deg = (r: number) => (r * 180) / Math.PI;

function angles(minute: number) {
  const d = skyAt(minute).sunDir;
  return { elevation: deg(Math.asin(d.y)), azimuth: deg(Math.atan2(d.z, d.x)), length: d.length() };
}

describe('skyAt', () => {
  test('each key minute shows that key exactly', () => {
    expect([hex(skyAt(0).top), hex(skyAt(0).horizon), hex(skyAt(0).sunDisc)]).toEqual(['#5C8FE0', '#FFC2A8', '#FF9E6B']);
    expect([hex(skyAt(30).top), hex(skyAt(30).horizon), hex(skyAt(30).sunDisc)]).toEqual(['#3DA9F2', '#BDE9FA', '#FFF1C9']);
    expect([hex(skyAt(60).top), hex(skyAt(60).horizon), hex(skyAt(60).sunDisc)]).toEqual(['#5872CF', '#FFB066', '#FF7F3A']);
  });

  test('minute 15 sits halfway from dawn to day, and minute 45 halfway from day to golden', () => {
    expect(hex(skyAt(15).top)).toBe(hex(new Color().lerpColors(new Color('#5C8FE0'), new Color('#3DA9F2'), 0.5)));
    expect(hex(skyAt(45).horizon)).toBe(hex(new Color().lerpColors(new Color('#BDE9FA'), new Color('#FFB066'), 0.5)));
  });

  test('fog is the horizon of the moment', () => {
    expect(hex(skyAt(20).fog)).toBe(hex(skyAt(20).horizon));
  });

  test('the sun rises low over the beach, peaks at 30 and ends at 24 degrees beyond the summit side', () => {
    const [dawn, noon, dusk] = [angles(0), angles(30), angles(60)];
    expect(dawn.elevation).toBeCloseTo(7, 6);
    expect(dawn.azimuth).toBeCloseTo(140, 6);
    expect(noon.elevation).toBeCloseTo(58, 6);
    expect(noon.azimuth).toBeCloseTo(40, 6);
    expect(dusk.elevation).toBeCloseTo(24, 6);
    expect(dusk.azimuth).toBeCloseTo(-60, 6);
    for (const a of [dawn, noon, dusk]) expect(a.length).toBeCloseTo(1, 9);
  });

  test.each(['fire', 'signs', 'meadow'] as const)('the mountain never hides the sun from the %s in the second half', (id) => {
    const { x, z } = STOPS[id];
    const eye = heightAt(x, z) + 1;
    for (let minute = 30; minute <= 60; minute++) {
      const d = skyAt(minute).sunDir;
      for (let far = 2; far < 250; far++) {
        const ground = heightAt(x + d.x * far, z + d.z * far);
        expect(eye + d.y * far, `minute ${minute}, ${far} m out`).toBeGreaterThan(ground);
      }
    }
  });

  test('the sun is brightest at 30 and three quarters as bright at either end', () => {
    expect(skyAt(30).sunIntensity).toBeCloseTo(1.9, 9);
    expect(skyAt(0).sunIntensity).toBeCloseTo(1.425, 9);
    expect(skyAt(60).sunIntensity).toBeCloseTo(1.425, 9);
  });

  test('minutes outside the hour clamp to its ends', () => {
    expect(hex(skyAt(-10).top)).toBe(hex(skyAt(0).top));
    expect(hex(skyAt(95).horizon)).toBe(hex(skyAt(60).horizon));
    expect(angles(95).elevation).toBeCloseTo(24, 6);
  });
});

test('skyAt rewrites the state it is given, and nothing of the earlier minute remains', () => {
  const held = createSky();
  const { top } = held;
  for (const minute of [0, 47, 12, 60]) {
    expect(skyInto(minute, held)).toBe(held);
    expect(held).toEqual(skyAt(minute));
  }
  expect(held.top).toBe(top);
});

describe('retroMinute', () => {
  test('a retro not yet started is at minute 0', () => {
    expect(retroMinute(null, 1_000_000)).toBe(0);
  });

  test('counts minutes since the start and clamps to the hour', () => {
    expect(retroMinute(0, 90_000)).toBe(1.5);
    expect(retroMinute(0, 75 * 60_000)).toBe(60);
    expect(retroMinute(10_000, 0)).toBe(0);
  });
});
