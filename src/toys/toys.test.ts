import { describe, expect, it } from 'vitest';
import type { CardId, PlayerId } from '../retro/types';
import { arcPoint, FLIGHT_CAP_MS, GRAVITY, island, land, type Terrain, type Throw } from './arc';
import { blocksGrab, type Carry, handPoint, KINDS, nextPlane, PLANE_IDS, type ToyKind, type ToyRef, spotAt, throwStart } from './model';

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
  const thrown = (wet: boolean, toy: ToyRef = card): Carry => ({
    at: 'thrown',
    toy,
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
    expect(spotAt(thrown(true, { kind: 'ball', id: 'ball' }), 1500).at).toBe('gone');
  });

  it('leaves the ball where it landed until it is grabbed again', () => {
    const c = thrown(false, { kind: 'ball', id: 'ball' });
    const dayLater = 1500 + 86_400_000;
    expect(spotAt(c, dayLater)).toEqual({ at: 'ground', point: { x: 0.5, y: 0, z: 0 } });
    expect(blocksGrab(c, dayLater)).toBe(false);
  });

  it('sends a landed plane back to the crate after its linger', () => {
    const c = thrown(false, { kind: 'plane', id: 'p0' });
    expect(spotAt(c, 1500 + KINDS.plane.lingerMs - 1).at).toBe('ground');
    expect(spotAt(c, 1500 + KINDS.plane.lingerMs).at).toBe('gone');
  });
});

describe('nextPlane', () => {
  const holding = (toy: ToyRef): Carry => ({ at: 'held', toy, holder: 'player000001' as PlayerId });

  it('is the first plane nobody has out, and fills gaps', () => {
    expect(nextPlane([], 0)).toBe('p0');
    expect(nextPlane([holding({ kind: 'plane', id: 'p0' }), holding({ kind: 'plane', id: 'p2' }), holding(card)], 0)).toBe('p1');
  });

  it('counts a lying plane as out, and one gone home as back', () => {
    const lying: Carry = {
      at: 'thrown',
      toy: { kind: 'plane', id: 'p0' },
      throw: { from: { x: 0, y: 2, z: 0 }, v: { x: 1, y: 0, z: 0 } },
      landing: { at: { x: 0.5, y: 0, z: 0 }, ms: 500, wet: false },
      thrownAt: 1000,
    };
    expect(nextPlane([lying], 1600)).toBe('p1');
    expect(nextPlane([lying], 1500 + KINDS.plane.lingerMs)).toBe('p0');
  });

  it('is null once every plane is out', () => {
    expect(nextPlane(PLANE_IDS.map((id) => holding({ kind: 'plane', id })), 0)).toBeNull();
  });
});

describe('handPoint', () => {
  // Facing +x, a body's right hand is on its +z side.
  const pose = { x: 5, y: 1, z: 2, ry: Math.PI / 2 };

  it.each(['card', 'ball'] as const)('holds a %s straight ahead, between both hands', (kind) => {
    const p = handPoint(pose, kind);
    expect(p.z).toBeCloseTo(2);
    expect(p.x).toBeGreaterThan(5.2);
    expect(p.y).toBeGreaterThan(1.2);
  });

  it('holds a plane ahead and to the right', () => {
    const p = handPoint(pose, 'plane');
    expect(p.x).toBeGreaterThan(5.2);
    expect(p.z).toBeGreaterThan(2.2);
  });
});

describe('throwStart', () => {
  const pose = { x: 0, y: 1, z: 0, ry: 0 };
  const kinds: readonly ToyKind[] = ['card', 'ball', 'plane'];

  it('leaves from the hand when the ground ahead is well below it', () => {
    for (const kind of kinds) expect(throwStart(pose, kind, flat(-2))).toEqual(handPoint(pose, kind));
  });

  it('leaves from just above the hand on level ground', () => {
    for (const kind of kinds) {
      const hand = handPoint(pose, kind), from = throwStart(pose, kind, flat(1));
      expect(from).toEqual({ ...hand, y: from.y });
      expect(from.y - hand.y).toBeGreaterThanOrEqual(0);
      expect(from.y - hand.y).toBeLessThan(0.25);
    }
  });

  it('clears the sea while wading, so the throw flies', () => {
    const wading = { ...pose, y: -0.9 };
    for (const kind of kinds) expect(land({ from: throwStart(wading, kind, flat(-0.9, true)), v: { x: 0, y: 4, z: 12 } }, flat(-0.9, true)).ms).toBeGreaterThan(400);
  });

  it('clears a slope that rises past the hand, so the throw flies', () => {
    const slope: Terrain = { heightAt: (_x, z) => 1 + 1.2 * z, isWater: () => false };
    for (const kind of kinds) {
      const from = throwStart(pose, kind, slope);
      expect(from.y).toBeGreaterThan(slope.heightAt(from.x, from.z) + 0.4);
      expect(land({ from, v: { x: 0, y: 9, z: 6 } }, slope).ms).toBeGreaterThan(200);
    }
  });
});
