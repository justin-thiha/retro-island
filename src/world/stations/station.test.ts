import { describe, expect, test } from 'vitest';
import type { ThemeId } from '../../retro/types';
import { OPEN_PHASES, PHASES } from '../../retro/types';
import { proceduralGround as ground } from '../ground/procedural';
import { isStopId, PHASE_STOP, STOPS } from '../ground/stops';
import { PAD_RADIUS, towers } from './layout';
import { CRYSTAL, openFor, SPOTS, stationAt } from './station';

describe('openFor', () => {
  test('a station opens the board only while the view is on a phase at its stop, and otherwise says when it opens', () => {
    for (const station of OPEN_PHASES) {
      for (const current of PHASES) {
        const here = station === current || (station === 'actions' && current === 'done');
        expect(openFor(station, { phase: current })).toEqual(here ? { kind: 'board' } : { kind: 'closed', opensIn: station });
      }
    }
  });
});

describe('SPOTS', () => {
  test('one station per trail phase, each at its own stop, done reuses the summit, then the crystal', () => {
    expect(SPOTS.map((s) => s.phase)).toEqual([...OPEN_PHASES, null]);
    expect(new Set(SPOTS.map((s) => s.id)).size).toBe(OPEN_PHASES.length + 1);
    expect(PHASE_STOP.done).toBe('summit');
    for (const s of SPOTS) {
      if (isStopId(s.id)) expect([s.position.x, s.position.z, s.radius]).toEqual([STOPS[s.id].x, STOPS[s.id].z, STOPS[s.id].r]);
    }
    expect(SPOTS.at(-1)).toBe(CRYSTAL);
  });
});

describe('CRYSTAL', () => {
  const { x, z } = CRYSTAL.position;

  test('stands on dry land within reach of the ridge, outside every other station', () => {
    expect(ground.isWater(x, z)).toBe(false);
    for (const s of SPOTS.filter((s) => s !== CRYSTAL)) {
      expect(Math.hypot(x - s.position.x, z - s.position.z)).toBeGreaterThan(s.radius + CRYSTAL.radius);
    }
    expect(Math.hypot(x - STOPS.ridge.x, z - STOPS.ridge.z)).toBeLessThan(STOPS.ridge.r + 2 * CRYSTAL.radius);
  });

  test('clears every tower pad and every collider, with a dozen themes at either stop', () => {
    const themes = Array.from({ length: 12 }, (_, i) => ({ id: `t${i}` as ThemeId, name: `t${i}` }));
    for (const phase of ['cluster', 'vote'] as const) {
      for (const t of towers({ phase, themes, cards: [] }, ground.heightAt)) {
        expect(Math.hypot(x - t.base.x, z - t.base.z)).toBeGreaterThan(PAD_RADIUS + CRYSTAL.radius);
      }
    }
    for (const c of ground.colliders) expect(Math.hypot(x - c.x, z - c.z)).toBeGreaterThan(c.r + CRYSTAL.radius);
  });
});

describe('stationAt', () => {
  test('finds the station whose radius holds the point, inclusive at the edge', () => {
    const { x, z, r } = STOPS.meadow;
    expect(stationAt({ x, z }, SPOTS)?.id).toBe('meadow');
    expect(stationAt({ x: x + r, z }, SPOTS)?.id).toBe('meadow');
    expect(stationAt({ x: x + r + 0.01, z }, SPOTS)).toBeNull();
  });

  test('between stations there is none, and overlapping radii resolve to the nearer centre', () => {
    expect(stationAt({ x: 0, z: 80 }, SPOTS)).toBeNull();
    const a = { id: 'fire' as const, phase: 'context' as const, position: { x: 0, z: 0 }, radius: 10 };
    const b = { id: 'signs' as const, phase: 'review' as const, position: { x: 8, z: 0 }, radius: 10 };
    expect(stationAt({ x: 3, z: 0 }, [a, b])?.id).toBe('fire');
    expect(stationAt({ x: 5, z: 0 }, [a, b])?.id).toBe('signs');
  });
});
