import { describe, expect, test } from 'vitest';
import look from '../../../art/island/look.json';
import { formatOf, type FormatId } from '../../retro/formats';
import { LIMITS } from '../../retro/rules';
import { PHASES, type Phase, type PlayerId, type ThemeId } from '../../retro/types';
import { PLANE_IDS } from '../../toys/model';
import { distanceToTrail } from '../ground/ground';
import { islandGround } from '../ground/island';
import { PHASE_STOP, STOPS } from '../ground/stops';
import { signLayout } from '../signLayout';
import { ARRIVAL_SPREAD, arrivalAt } from '../spawn';
import { ridgeBenches } from '../stations/cave';
import { BLOCK_SIZE, flags, gatherBlocks, monoliths, PAD_RADIUS, towers } from '../stations/layout';
import { CRYSTAL } from '../stations/station';
import { BALL_RADIUS, ballHome, crateHome, planeHome } from './home';

const { heightAt } = islandGround;
const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** What a full retro puts at each phase's stop, as circles on the ground. */
function occupied(phase: Phase, formatId: FormatId = 'classic'): { x: number; z: number; r: number }[] {
  const stop = STOPS[PHASE_STOP[phase]];
  const at = (x: number, z: number, r: number) => ({ x: stop.x + x, z: stop.z + z, r });
  switch (PHASE_STOP[phase]) {
    case 'fire': {
      const crate = crateHome(heightAt);
      // Campfire.tsx: the stone ring, and four benches 2.4 m long on a 4 m circle.
      return [at(0, 0, 2), { x: crate.x, z: crate.z, r: 1.2 }, ...[0, 1, 2, 3].map((i) => at(Math.cos(i * (Math.PI / 2) + 0.4) * 4, Math.sin(i * (Math.PI / 2) + 0.4) * 4, 1.3))];
    }
    case 'signs':
      return Array.from({ length: LIMITS.previous }, (_, i) => signLayout(i + 1)).flat().map((s) => at(s.x, s.z, 1.2));
    case 'meadow': {
      const format = formatOf(formatId);
      // The same 72 cards whatever the columns.
      const full = {
        cards: [], myCards: [], format, pending: Object.fromEntries(format.columns.map((c) => [c.id, 72 / format.columns.length])),
      } as unknown as Parameters<typeof gatherBlocks>[0];
      return [...gatherBlocks(full, heightAt).faceDown.map((b) => ({ x: b.x, z: b.z, r: BLOCK_SIZE * 0.71 })), ...monoliths(format).map((m) => ({ x: m.x, z: m.z, r: 2.6 }))];
    }
    case 'stack':
    case 'ridge': {
      const themes = Array.from({ length: 16 }, (_, i) => ({ id: `t${i}` as ThemeId, name: `t${i}` }));
      const pads = towers({ phase, cards: [], themes } as unknown as Parameters<typeof towers>[0], heightAt).map((t) => ({ ...t.base, r: PAD_RADIUS }));
      // The brazier stands in front of whichever tower is being discussed.
      const braziers = pads.map((p) => ({ x: p.x, z: p.z + PAD_RADIUS + 1, r: 0.6 }));
      return [...pads, ...braziers, ...ridgeBenches().map((b) => ({ x: b.x, z: b.z, r: 1.7 })), { ...CRYSTAL.position, r: CRYSTAL.radius }];
    }
    case 'summit': {
      const actions = Array.from({ length: 16 }, (_, i) => ({ id: `a${i}`, stage: 'planted', owner: 'p' as PlayerId }));
      const planted = flags({ actions } as unknown as Parameters<typeof flags>[0], heightAt).map((f) => ({ x: f.x, z: f.z, r: 1.2 }));
      // fixtures.tsx: the cairn and the compass.
      return [...planted, at(0, 0, 0.5), at(3.6, -4.8, 1.8), at(-4.8, -3.6, 1)];
    }
  }
}

describe('the ball at home', () => {
  test.each(PHASES)('in %s it rests on dry ground beside the stop, clear of the trail, colliders and station', (phase) => {
    const home = ballHome(phase, heightAt);
    const stop = STOPS[PHASE_STOP[phase]];
    expect(home.y).toBeCloseTo(heightAt(home.x, home.z) + BALL_RADIUS);
    expect(heightAt(home.x, home.z)).toBeGreaterThan(0.1);
    expect(gap(home, stop)).toBeLessThan(10);
    expect(distanceToTrail(islandGround, home.x, home.z)).toBeGreaterThan(3);
    for (const c of islandGround.colliders) expect(gap(home, c)).toBeGreaterThan(c.r + BALL_RADIUS + 0.5);
    for (const o of occupied(phase)) expect(gap(home, o)).toBeGreaterThan(o.r + BALL_RADIUS);
  });

  test.each(['sailboat', 'starfish'] as const)('the meadow of a %s room leaves it clear', (format) => {
    for (const o of occupied('gather', format)) expect(gap(ballHome('gather', heightAt), o)).toBeGreaterThan(o.r + BALL_RADIUS);
  });

  test('nobody arrives on top of it', () => {
    for (const phase of PHASES) {
      const stop = STOPS[PHASE_STOP[phase]];
      const home = ballHome(phase, heightAt);
      if (PHASE_STOP[phase] === 'fire') expect(gap(home, arrivalAt(stop))).toBeGreaterThan(2);
      else expect(gap(home, stop)).toBeGreaterThan(ARRIVAL_SPREAD + BALL_RADIUS);
    }
  });

  test('the ground under it is near enough level to rest on', () => {
    for (const phase of PHASES) {
      const { x, z } = ballHome(phase, heightAt);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        expect(Math.abs(heightAt(x + dx * BALL_RADIUS, z + dz * BALL_RADIUS) - heightAt(x, z))).toBeLessThan(0.12);
      }
    }
  });
});

describe('the crate of planes', () => {
  test('holds one plane per seat in the room, each in its own slot', () => {
    expect(PLANE_IDS).toHaveLength(LIMITS.players);
    expect(look.throwables.pile.planes).toBe(LIMITS.players);
    expect(PLANE_IDS).toEqual(Array.from({ length: LIMITS.players }, (_, i) => `p${i}`));
    const slots = PLANE_IDS.map((id) => planeHome(id, heightAt));
    expect(new Set(slots.map((s) => `${s.x.toFixed(3)},${s.z.toFixed(3)}`)).size).toBe(LIMITS.players);
    const crate = crateHome(heightAt);
    for (const s of slots) expect(gap(s, crate)).toBeLessThan(1);
    expect(gap(crate, STOPS.fire)).toBeCloseTo(look.throwables.pile.r);
  });
});
