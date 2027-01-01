import { describe, expect, test } from 'vitest';
import { LIMITS } from '../../retro/rules';
import type { ThemeId } from '../../retro/types';
import { distanceToTrail } from '../ground/ground';
import { islandGround } from '../ground/island';
import { STOPS } from '../ground/stops';
import type { Measure } from '../sheetLayout';
import { ridgeBenches } from './cave';
import { PAD_RADIUS, towers } from './layout';
import { CRYSTAL } from './station';
import { FACE, layoutSign, SIGN, SIGN_COLLIDERS } from './topicSign';

const themes = Array.from({ length: 20 }, (_, i) => ({ id: `t${i}` as ThemeId, name: `t${i}` }));
const pads = towers({ phase: 'vote', cards: [], themes }, islandGround.heightAt).map((t) => t.base);
/** Every point of the sign keeps `room` metres from `at`. */
const clear = (at: { x: number; z: number }, room: number) => {
  for (const c of SIGN_COLLIDERS) expect(Math.hypot(c.x - at.x, c.z - at.z) - c.r).toBeGreaterThan(room);
};

describe('where the sign stands', () => {
  test('it blocks walking, clear of the trail, the towers and their braziers, the benches and the crystal', () => {
    for (const c of SIGN_COLLIDERS) {
      expect(islandGround.colliders).toContainEqual(c);
      expect(distanceToTrail(islandGround, c.x, c.z)).toBeGreaterThan(4);
    }
    for (const p of pads) {
      clear(p, PAD_RADIUS + 0.5);
      clear({ x: p.x, z: p.z + PAD_RADIUS + 1 }, 1.5);
    }
    for (const b of ridgeBenches()) clear(b, 1.7);
    clear(CRYSTAL.position, CRYSTAL.radius);
  });

  test('nobody can walk through it: the circles overlap from post to post', () => {
    SIGN_COLLIDERS.slice(1).forEach((c, i) => {
      const last = SIGN_COLLIDERS[i]!;
      expect(Math.hypot(c.x - last.x, c.z - last.z)).toBeLessThanOrEqual(c.r + last.r);
    });
  });

  test('it faces the middle of the ridge, and does not stand between there and the crystal', () => {
    const to = Math.atan2(STOPS.ridge.x - SIGN.x, STOPS.ridge.z - SIGN.z);
    expect(Math.cos(to - SIGN.yaw)).toBeGreaterThan(Math.cos(Math.PI / 6));
    // The crystal lies due east of the ridge's middle, so the sign must stay on one side of that line.
    expect(CRYSTAL.position.z).toBe(STOPS.ridge.z);
    for (const c of SIGN_COLLIDERS) expect(c.z - c.r).toBeGreaterThan(STOPS.ridge.z + 1.5);
  });
});

describe('what is written on it', () => {
  /** Every character a full em wide, the widest a letter gets. */
  const wide: Measure = (text, font) => [...text].length * font.size;
  const WIDE_NAME = 'W'.repeat(LIMITS.shortText);
  const squash = (s: string) => s.replace(/\s+/g, '');

  test('the name comes first and larger, and the note keeps its line breaks', () => {
    const lines = layoutSign('Flow', 'Split it\n\nTry a week', wide);
    expect(lines.map((l) => l.text)).toEqual(['Flow', 'Split it', 'Try a week']);
    const [name, first, last] = lines;
    expect(name!.font.bold && name!.font.size > first!.font.size).toBe(true);
    expect(last!.y - first!.y).toBeCloseTo(2 * 1.25 * first!.font.size);
  });

  test('a topic with no note shows its name alone', () => {
    expect(layoutSign('Flow', '', wide).map((l) => l.text)).toEqual(['Flow']);
  });

  test.each([
    ['one unbroken word', 'W'.repeat(LIMITS.longText)],
    ['wide words', 'WWWWWW '.repeat(40)],
    ['emoji', '😀'.repeat(LIMITS.longText)],
    ['several line breaks', `${`${'W'.repeat(34)}\n`.repeat(8)}`],
    ['nothing but line breaks', 'W\n'.repeat(LIMITS.longText / 2)],
  ])('the longest note fits whole, at a size to read: %s', (_what, note) => {
    const lines = layoutSign(WIDE_NAME, note, wide);
    expect(squash(lines.map((l) => l.text).join(''))).toBe(WIDE_NAME + squash(note));
    for (const l of lines) {
      expect(l.x + wide(l.text, l.font)).toBeLessThanOrEqual(FACE.width - FACE.margin + 0.01);
      expect(l.y + l.font.size * 0.25).toBeLessThanOrEqual(FACE.height);
      expect(l.font.size).toBeGreaterThanOrEqual(24);
    }
  });
});
