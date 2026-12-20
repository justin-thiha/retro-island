import { describe, expect, it } from 'vitest';
import type { CardId, PlayerId } from '../retro/types';
import { arcPoint, FLIGHT_CAP_MS, GRAVITY, island, land, type Terrain, type Throw } from './arc';
import { blocksGrab, type Carry, handPoint, KINDS, spotAt } from './model';

const flat = (h: number, water = false): Terrain => ({ heightAt: () => h, isWater: () => water });
const card = { kind: 'card', id: 'card00000001' as CardId } as const;

describe('arc', () => {
  it('starts at the hand and falls under gravity', () => {
    const t: Throw = { from: { x: 1, y: 2, z: 3 }, v: { x: 4, y: 0, z: 0 } };
    expect(arcPoint(t, 0)).toEqual({ x: 1, y: 2, z: 3 });
    const p = arcPoint(t, 1000);
    expect(p.x).toBeCloseTo(5);
    expect(p.y).toBeCloseTo(2 + GRAVITY / 2);
  });

  it('lands where the analytic arc meets flat ground', () => {
    const t: Throw = { from: { x: 0, y: 3, z: 0 }, v: { x: 5, y: 6, z: 0 } };
    const l = land(t, flat(1));
    const s = (6 + Math.sqrt(36 - 4 * (GRAVITY / 2) * 2)) / -GRAVITY;
    expect(l.ms / 1000).toBeCloseTo(s, 2);
    expect(l.at.x).toBeCloseTo(5 * s, 1);
    expect(l.at.y).toBe(1);
    expect(l.wet).toBe(false);
  });

  it('comes down on the sea surface, wet, where the ground is below it', () => {
    const l = land({ from: { x: 0, y: 2, z: 0 }, v: { x: 1, y: 0, z: 0 } }, flat(-3, true));
    expect(l.at.y).toBe(0);
    expect(l.wet).toBe(true);
  });

  it('caps a flight that never meets the ground and calls it wet', () => {
    const l = land({ from: { x: 0, y: 2, z: 0 }, v: { x: 0, y: 40, z: 0 } }, flat(-3));
    expect(l.ms).toBe(FLIGHT_CAP_MS);
    expect(l.wet).toBe(true);
  });

  it('gives the same landing every time on the island', () => {
    const t: Throw = { from: { x: 0, y: 5, z: 0 }, v: { x: 6, y: 4, z: 2 } };
    expect(land(t, island)).toEqual(land(t, island));
    const l = land(t, island);
    expect(l.at.y).toBeCloseTo(Math.max(island.heightAt(l.at.x, l.at.z), 0));
  });
});

describe('spotAt', () => {
  const thrown = (wet: boolean): Carry => ({
    at: 'thrown',
    toy: card,
    throw: { from: { x: 0, y: 2, z: 0 }, v: { x: 1, y: 0, z: 0 } },
    landing: { at: { x: 0.5, y: 0, z: 0 }, ms: 500, wet },
    thrownAt: 1000,
  });

  it('keeps a held toy in its holder hand', () => {
    const c: Carry = { at: 'held', toy: card, holder: 'player000001' as PlayerId };
    expect(spotAt(c, 0)).toEqual({ at: 'hand', holder: 'player000001' });
    expect(blocksGrab(c, 0)).toBe(true);
  });

  it('flies, lies grabbable for the linger, then goes home', () => {
    const c = thrown(false);
    expect(spotAt(c, 1200).at).toBe('air');
    expect(blocksGrab(c, 1200)).toBe(true);
    expect(spotAt(c, 1500)).toEqual({ at: 'ground', point: { x: 0.5, y: 0, z: 0 } });
    expect(blocksGrab(c, 1500)).toBe(false);
    expect(spotAt(c, 1500 + KINDS.card.lingerMs).at).toBe('gone');
  });

  it('sends a wet landing home on impact', () => {
    expect(spotAt(thrown(true), 1500).at).toBe('gone');
  });
});

describe('handPoint', () => {
  it('sits in front of the chest along (sin ry, cos ry)', () => {
    const p = handPoint({ x: 0, y: 1, z: 0, ry: Math.PI / 2 });
    expect(p.x).toBeCloseTo(0.7);
    expect(p.y).toBeCloseTo(2.1);
    expect(p.z).toBeCloseTo(0);
  });
});
