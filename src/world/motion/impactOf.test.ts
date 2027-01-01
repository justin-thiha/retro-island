import { expect, test, vi } from 'vitest';
import type { PlayerView } from '../../retro/project';
import type { MotionKind } from './diff';

vi.stubGlobal('window', {});
const { impactOf } = await import('./impactOf');

const ground = { heightAt: (x: number, z: number) => 1 + x * 0.1 - z * 0.05 };
const view = {
  phase: 'vote',
  themes: [{ id: 't1' }, { id: 't2' }],
  cards: [{ id: 'c1', theme: 't1', column: 'well', author: null }],
  votes: { kind: 'open', mine: ['t1', 't2', 't1'] },
  previous: [{ id: 'p1' }, { id: 'p2' }],
  actions: [{ id: 'a1', kind: 'action', stage: 'planted' }],
} as unknown as PlayerView;
const of = (kind: MotionKind, name: string) => impactOf({ kind, key: `${kind}:${name}`, delayMs: 0 }, view, ground);

test('a pebble lands on its own tower, at its foot', () => {
  const [first, second] = [of('settle', 't1:0')!, of('settle', 't1:1')!];
  expect(first).toMatchObject({ effect: 'impactPebble', tower: 't1' });
  expect(second.tower).toBe('t1');
  expect([second.place.x, second.place.z]).not.toEqual([first.place.x, first.place.z]);
  expect(of('settle', 't2:0')!.place.ground).toBeLessThan(first.place.ground);
});

test('a flag lands on the ground it stands in', () => {
  const { effect, place } = of('unfurl', 'a1')!;
  expect(effect).toBe('impactFlag');
  expect(place.ground).toBeCloseTo(ground.heightAt(place.x, place.z));
  expect(place.slope!.x).toBeCloseTo(0.1);
});

test('a post lands along the way it fell, out from the stop', () => {
  const { effect, place } = of('topple', 'p2')!;
  expect(effect).toBe('impactSignpost');
  expect(Math.hypot(place.along!.x, place.along!.z)).toBeCloseTo(1);
});

test('nothing for a card in any motion, a log, a carried post or a thing the view does not hold', () => {
  for (const [kind, name] of [['land', 'well:0'], ['land', 'd1'], ['flip', 'c1'], ['grow', 'c1'], ['carry', 'p1'], ['catch', '0'], ['settle', 't1:9'], ['unfurl', 'gone'], ['topple', 'gone']] as const) expect(of(kind, name), `${kind} ${name}`).toBeNull();
});
