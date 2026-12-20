import { describe, expect, test } from 'vitest';
import type { CardId, PlayerId } from '../../retro/types';
import { THROW_SPEED_MAX } from '../../toys/arc';
import { KINDS } from '../../toys/model';
import type { ToyState } from '../../net/toys';
import { carriedCards, grabIntent, nextChange, throwVelocity } from './intent';

const A = 'cardAAAAAAAA' as CardId;
const B = 'cardBBBBBBBB' as CardId;
const view = { cards: [{ id: A, column: 'well' as const, text: 'a', theme: null }, { id: B, column: 'well' as const, text: 'b', theme: null }], crystal: B };
const aimAt = (id: string) => ({ kind: 'card' as const, id, distance: 2 });

describe('grabIntent', () => {
  test('empty hands grab a revealed cube, and nothing else', () => {
    expect(grabIntent(view, null, aimAt(A), null)).toEqual({ kind: 'grab', toy: { kind: 'card', id: A } });
    expect(grabIntent(view, null, aimAt('draftDDDDDDD'), null)).toBeNull();
    expect(grabIntent(view, null, aimAt(B), null)).toBeNull();
    expect(grabIntent(view, null, { kind: 'tower', id: 'x', distance: 1 }, null)).toBeNull();
    expect(grabIntent(view, null, null, 'crystal')).toBeNull();
  });

  test('a full hand places at the crystal and drops anywhere else, whatever the aim', () => {
    const mine = { kind: 'card' as const, id: A };
    expect(grabIntent(view, mine, aimAt(B), 'crystal')).toEqual({ kind: 'place', card: A });
    expect(grabIntent(view, mine, aimAt(B), 'ridge')).toEqual({ kind: 'drop' });
    expect(grabIntent(view, mine, null, null)).toEqual({ kind: 'drop' });
  });
});

test('throwVelocity follows the look, lifted, within the server speed limit', () => {
  const v = throwVelocity({ x: 1, y: 0, z: 0 });
  expect(v.x).toBeGreaterThan(0);
  expect(v.y).toBeGreaterThan(0);
  expect(v.z).toBe(0);
  expect(Math.hypot(v.x, v.y, v.z)).toBeLessThanOrEqual(THROW_SPEED_MAX);
});

describe('carried cards over time', () => {
  const state: ToyState = {
    on: true,
    riders: new Map(),
    carried: [
      { at: 'held', toy: { kind: 'card', id: A }, holder: 'p00000000001' as PlayerId },
      { at: 'thrown', toy: { kind: 'card', id: B }, throw: { from: { x: 0, y: 2, z: 0 }, v: { x: 1, y: 0, z: 0 } }, landing: { at: { x: 1, y: 0, z: 0 }, ms: 500, wet: false }, thrownAt: 1000 },
    ],
  };

  test('a thrown card stays off its home slot until its linger ends', () => {
    expect([...carriedCards(state, 1200)]).toEqual([A, B]);
    expect([...carriedCards(state, 1500 + KINDS.card.lingerMs)]).toEqual([A]);
  });

  test('the next change is the landing, then the end of the linger, then none', () => {
    expect(nextChange(state, 1200)).toBe(1500);
    expect(nextChange(state, 1500)).toBe(1500 + KINDS.card.lingerMs);
    expect(nextChange(state, 1500 + KINDS.card.lingerMs)).toBeNull();
  });
});
