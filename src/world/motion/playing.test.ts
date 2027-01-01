import { afterEach, beforeAll, expect, test, vi } from 'vitest';
import type { ActionId, CardId, ThemeId } from '../../retro/types';
import { project } from '../../retro/project';
import { A, as, B, F, goTo, play as apply, room, testCtx } from '../../retro/testkit';
import { DURATION_MS, motionKey, motions, undone, type Motion, type MotionKind } from './diff';

vi.stubGlobal('window', {});
const { gsap } = await import('./clock');
const { anyPlaying, LANDS_MS, play, poseOf, REST, stopAll } = await import('./playing');

let clock = 0;
const run = (ms: number) => {
  clock += ms;
  gsap.updateRoot(clock / 1000);
};
beforeAll(() => run(1000));
afterEach(() => {
  stopAll();
});

const flip = (delayMs: number): Motion => ({ key: motionKey('flip', 'c' as CardId), kind: 'flip', delayMs });
const kinds = Object.keys(DURATION_MS) as MotionKind[];

test('a flip waits face down for its turn, from the moment it is asked for', () => {
  const at = play(flip(300));
  expect(at).toBeCloseTo(clock + 300);
  expect(poseOf(flip(0).key)!.turn).toBeCloseTo(Math.PI);
  run(290);
  expect(poseOf(flip(0).key)!.turn).toBeCloseTo(Math.PI);
  run(60);
  expect(poseOf(flip(0).key)!.turn).toBeLessThan(Math.PI / 2);
});

test('a landing is told once, as the thing comes down, and never for one stopped before', () => {
  for (const kind of ['settle', 'unfurl', 'topple'] as const) {
    const landed = vi.fn();
    play({ key: `${kind}:x`, kind, delayMs: 0 }, undefined, { landed });
    run(LANDS_MS[kind] - 5);
    expect(landed, kind).not.toHaveBeenCalled();
    run(10);
    expect(landed, kind).toHaveBeenCalledOnce();
    run(1000);
    expect(landed, kind).toHaveBeenCalledOnce();
  }
  const never = vi.fn();
  play({ key: 'settle:x', kind: 'settle', delayMs: 0 }, undefined, { landed: never });
  run(100);
  stopAll();
  run(1000);
  expect(never).not.toHaveBeenCalled();
});

test('a turning cube never dips into the ground', () => {
  play(flip(0));
  for (let ms = 0; ms < DURATION_MS.flip - 1; ms++) {
    const { y, turn, scale } = poseOf(flip(0).key)!;
    const reach = 0.575 * scale * (Math.abs(Math.cos(turn)) + Math.abs(Math.sin(turn)));
    expect(y - reach, `${ms} ms`).toBeGreaterThanOrEqual(-0.575 - 1e-9);
    run(1);
  }
});

test.each(kinds)('%s starts away from rest or soon leaves it, comes back to rest and is gone inside its time', (kind) => {
  const key = `${kind}:x` as const;
  const ended = vi.fn();
  play({ key, kind, delayMs: 0 }, { x: 1, y: 3, z: -2 }, { ended });
  const pose = poseOf(key)!;
  run(60);
  expect(pose).not.toEqual(REST);
  let ms = 60;
  while (poseOf(key)) {
    expect(ended).not.toHaveBeenCalled();
    run(5);
    ms += 5;
    expect(ms).toBeLessThanOrEqual(DURATION_MS[kind] + 5);
  }
  for (const part of Object.keys(REST) as (keyof typeof REST)[]) expect(pose[part], part).toBeCloseTo(REST[part], 6);
  expect(ended).toHaveBeenCalledOnce();
  expect(anyPlaying()).toBe(false);
});

test('one long frame still ends every kind at rest', () => {
  const poses = kinds.map((kind) => {
    play({ key: `${kind}:x`, kind, delayMs: 0 }, { x: 1, y: 3, z: -2 });
    return poseOf(`${kind}:x`)!;
  });
  run(2000);
  expect(anyPlaying()).toBe(false);
  for (const pose of poses) for (const part of Object.keys(REST) as (keyof typeof REST)[]) expect(pose[part], part).toBeCloseTo(REST[part], 6);
});

test('the kinds that land are back on their spot when they say so', () => {
  for (const kind of Object.keys(LANDS_MS) as (keyof typeof LANDS_MS)[]) {
    play({ key: `${kind}:x`, kind, delayMs: 0 }, { x: 1, y: 3, z: -2 });
    run(LANDS_MS[kind]);
    const { x, y, z } = poseOf(`${kind}:x`)!;
    for (const off of [x, y, z]) expect(off, kind).toBeCloseTo(0, 2);
  }
});

test('the same thing moving again starts over, and stopping leaves nothing playing', () => {
  const key = motionKey('settle', 't' as ThemeId, 0);
  const ended = vi.fn();
  play({ key, kind: 'settle', delayMs: 0 }, undefined, { ended });
  run(200);
  play({ key, kind: 'settle', delayMs: 0 });
  expect(ended).toHaveBeenCalledOnce();
  expect(poseOf(key)!.y).toBe(2);
  play({ key: motionKey('unfurl', 'a' as ActionId), kind: 'unfurl', delayMs: 0 });
  stopAll();
  expect(anyPlaying()).toBe(false);
});

test.each(['open', 'carried'] as const)('a post marked done and then %s stops falling, and never lands', (kind) => {
  const ctx = testCtx();
  const s = goTo(apply(room(ctx), ctx, [as(F), { type: 'previous/set', items: [{ text: 'old', ownerHint: '', due: '' }] }]), ctx, 'review');
  const { id } = s.previous[0]!;
  const done = apply(s, ctx, [as(A), { type: 'previous/mark', id, status: { kind: 'done' } }]);
  const after = apply(done, ctx, [as(A), { type: 'previous/mark', id, status: { kind } }]);
  const landed = vi.fn();
  // As Motions does on each change of view.
  const change = (from: typeof s, to: typeof s) => {
    const next = project(to, B);
    stopAll((key) => undone(key, next));
    for (const m of motions(project(from, B), next)) play(m, undefined, { landed: () => landed(m.kind) });
  };
  change(s, done);
  run(150);
  change(done, after);
  expect(poseOf(motionKey('topple', id))).toBeUndefined();
  expect(poseOf(motionKey('carry', id)) !== undefined).toBe(kind === 'carried');
  run(1000);
  expect(landed.mock.calls).toEqual(kind === 'carried' ? [['carry']] : []);
});
