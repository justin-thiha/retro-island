import { describe, expect, test } from 'vitest';
import type { CardId, PlayerId } from '../../retro/types';
import { THROW_SPEED_MAX } from '../../toys/arc';
import { DEFAULT_EXTRAS } from '../../toys/extras';
import { type Carry, KINDS, PLANE_IDS, type ToyRef } from '../../toys/model';
import type { RoomError } from '../../net/retroRoom';
import type { ToyState } from '../../net/toys';
import { MAX_STACK } from '../../toys/stack';
import { carriedCards, CRATE, gAction, grabFromCrate, grabHint, grabIntent, nextChange, type GScene, throwVelocity } from './intent';

const A = 'cardAAAAAAAA' as CardId;
const B = 'cardBBBBBBBB' as CardId;
const view = { phase: 'vote' as const, cards: [{ id: A, column: 'well' as const, text: 'a', theme: null }, { id: B, column: 'well' as const, text: 'b', theme: null }], crystal: B };
const aimAt = (id: string) => ({ kind: 'card' as const, id, distance: 2 });

describe('grabIntent', () => {
  test('empty hands grab a revealed cube, and nothing else', () => {
    expect(grabIntent(view, null, aimAt(A), null, 'p3')).toEqual({ kind: 'grab', toy: { kind: 'card', id: A } });
    expect(grabIntent(view, null, aimAt('draftDDDDDDD'), null, 'p3')).toBeNull();
    expect(grabIntent(view, null, aimAt(B), null, 'p3')).toBeNull();
    expect(grabIntent(view, null, { kind: 'tower', id: 'x', distance: 1 }, null, 'p3')).toBeNull();
    expect(grabIntent(view, null, null, 'crystal', 'p3')).toBeNull();
  });

  test('a full hand places at the crystal and drops anywhere else, whatever the aim', () => {
    const mine = { kind: 'card' as const, id: A };
    expect(grabIntent(view, mine, aimAt(B), 'crystal', 'p3')).toEqual({ kind: 'place', card: A });
    expect(grabIntent(view, mine, aimAt(B), 'ridge', 'p3')).toEqual({ kind: 'drop' });
    expect(grabIntent(view, mine, null, null, 'p3')).toEqual({ kind: 'drop' });
  });

  test('the ball is grabbed as itself, and a full hand drops it, at the crystal too', () => {
    const ball = { kind: 'ball', id: 'ball' } as const;
    expect(grabIntent(view, null, { ...ball, distance: 2 }, null, 'p3')).toEqual({ kind: 'grab', toy: ball });
    expect(grabIntent(view, ball, aimAt(A), 'crystal', 'p3')).toEqual({ kind: 'drop' });
  });

  test('the crate hands out the next plane, and nothing once it is empty', () => {
    const crate = { kind: 'plane', id: CRATE, distance: 2 } as const;
    expect(grabIntent(view, null, crate, null, 'p3')).toEqual({ kind: 'grab', toy: { kind: 'plane', id: 'p3' } });
    expect(grabIntent(view, null, crate, null, null)).toBeNull();
  });

  test('a plane on the ground is grabbed by its own id', () => {
    expect(grabIntent(view, null, { kind: 'plane', id: 'p7', distance: 2 }, null, 'p3')).toEqual({ kind: 'grab', toy: { kind: 'plane', id: 'p7' } });
  });
});

describe('gAction', () => {
  const YOU = 'p00000000001' as PlayerId, BEN = 'p00000000002' as PlayerId, CYD = 'p00000000003' as PlayerId;
  const ALL_ON = { ...DEFAULT_EXTRAS, throwPlayers: true };
  const BALL = { kind: 'ball', id: 'ball' } as const;
  const ball = { ...BALL, distance: 2 };
  const card = { kind: 'card', id: A } as const;
  const crate = { kind: 'plane', id: CRATE, distance: 2 } as const;
  const held = (toy: ToyRef, holder = YOU): Carry => ({ at: 'held', toy, holder });
  const thrown = (toy: ToyRef): Carry => ({ at: 'thrown', toy, throw: { from: { x: 0, y: 2, z: 0 }, v: { x: 1, y: 0, z: 0 } }, landing: { at: { x: 1, y: 0, z: 0 }, ms: 500, wet: false }, thrownAt: 1000 });
  const g = ({ toys, ...scene }: Partial<Omit<GScene, 'toys'>> & { toys?: Partial<ToyState> }) =>
    gAction({ view, you: YOU, aim: null, body: null, station: null, now: 1200, ...scene, toys: { extras: ALL_ON, carried: [], riders: new Map(), reactions: null, ...toys } });

  test('empty hands grab the ball, a plane from the crate, a revealed card or a teammate', () => {
    expect(g({ aim: ball })).toEqual({ kind: 'grab', toy: BALL });
    expect(g({ aim: crate })).toEqual({ kind: 'grab', toy: { kind: 'plane', id: 'p0' } });
    expect(g({ aim: aimAt(A) })).toEqual({ kind: 'grab', toy: card });
    expect(g({ body: { id: BEN, distance: 2 } })).toEqual({ kind: 'grabPlayer', id: BEN });
  });

  test("nothing once the kind's extra is off, or before the room has sent its extras", () => {
    expect(g({ aim: ball, toys: { extras: { ...ALL_ON, throwables: false } } })).toBeNull();
    expect(g({ aim: aimAt(A), toys: { extras: { ...ALL_ON, grab: false } } })).toBeNull();
    expect(g({ body: { id: BEN, distance: 2 }, toys: { extras: DEFAULT_EXTRAS } })).toBeNull();
    expect(g({ aim: ball, toys: { extras: null } })).toBeNull();
  });

  test('the nearer of a body and a toy wins, and only toys can be nearer', () => {
    expect(g({ aim: ball, body: { id: BEN, distance: 1.5 } })).toEqual({ kind: 'grabPlayer', id: BEN });
    expect(g({ aim: ball, body: { id: BEN, distance: 2.5 } })).toEqual({ kind: 'grab', toy: BALL });
    expect(g({ aim: { kind: 'flag', id: 'x', distance: 1 }, body: { id: BEN, distance: 2.5 } })).toEqual({ kind: 'grabPlayer', id: BEN });
  });

  test('full hands put down what they hold, whatever is aimed at, and place a card at the crystal', () => {
    const toys = { carried: [held(card)] };
    expect(g({ aim: ball, body: { id: BEN, distance: 1 }, toys })).toEqual({ kind: 'drop' });
    expect(g({ station: 'crystal', toys })).toEqual({ kind: 'place', card: A });
    expect(g({ station: 'crystal', toys: { carried: [held(BALL)] } })).toEqual({ kind: 'drop' });
  });

  test('in a finished retro the crystal takes no card, so G puts it down there too', () => {
    expect(g({ view: { ...view, phase: 'done' }, station: 'crystal', toys: { carried: [held(card)] } })).toEqual({ kind: 'drop' });
  });

  test('a stack on your head comes first: G sets its top down', () => {
    const riders = new Map([[BEN, YOU], [CYD, BEN]]);
    expect(g({ aim: ball, toys: { riders } })).toEqual({ kind: 'setDownPlayer', id: CYD });
    expect(g({ toys: { riders, carried: [held(BALL)] } })).toEqual({ kind: 'setDownPlayer', id: CYD });
  });

  test('a carried player reaches for toys but not for players, and only with nobody on their own head', () => {
    const riders = new Map([[YOU, BEN]]);
    expect(g({ aim: ball, body: { id: BEN, distance: 1 }, toys: { riders } })).toEqual({ kind: 'grab', toy: BALL });
    expect(g({ body: { id: BEN, distance: 1 }, toys: { riders } })).toBeNull();
    const middle = new Map([[YOU, BEN], [CYD, YOU]]);
    expect(g({ aim: ball, toys: { riders: middle } })).toBeNull();
    expect(g({ toys: { riders: middle, carried: [held(BALL)] } })).toEqual({ kind: 'drop' });
  });

  test('a stack already as tall as they go cannot be lifted', () => {
    const tower = Array.from({ length: MAX_STACK }, (_, i) => (i === 0 ? BEN : (`q${i}` as PlayerId)));
    const riders = (n: number) => new Map(tower.slice(1, n).map((p, i) => [p, tower[i]!] as const));
    expect(g({ body: { id: BEN, distance: 1 }, toys: { riders: riders(MAX_STACK - 1) } })).toEqual({ kind: 'grabPlayer', id: BEN });
    expect(g({ body: { id: BEN, distance: 1 }, toys: { riders: riders(MAX_STACK) } })).toBeNull();
  });

  test('nothing for the card on the crystal or an empty crate', () => {
    expect(g({ aim: aimAt(B) })).toBeNull();
    expect(g({ aim: crate, toys: { carried: PLANE_IDS.map((id) => held({ kind: 'plane', id }, BEN)) } })).toBeNull();
  });

  test('nothing for a toy in the air or in another hand, until it lies on the ground', () => {
    expect(g({ aim: ball, toys: { carried: [held(BALL, BEN)] } })).toBeNull();
    expect(g({ aim: ball, toys: { carried: [thrown(BALL)] } })).toBeNull();
    expect(g({ aim: ball, now: 1600, toys: { carried: [thrown(BALL)] } })).toEqual({ kind: 'grab', toy: BALL });
  });

  test('the hint words what G does', () => {
    const nameOf = (id: PlayerId) => (id === BEN ? 'Ben' : undefined);
    expect(grabHint({ kind: 'grab', toy: BALL }, nameOf)).toEqual({ at: 'aim', kind: 'ball' });
    expect(grabHint({ kind: 'grabPlayer', id: BEN }, nameOf)).toEqual({ at: 'aim', kind: 'player', name: 'Ben' });
    expect(grabHint({ kind: 'drop' }, nameOf)).toEqual({ at: 'held', crystal: false });
    expect(grabHint({ kind: 'place', card: A }, nameOf)).toEqual({ at: 'held', crystal: true });
    expect(grabHint({ kind: 'setDownPlayer', id: BEN }, nameOf)).toBeNull();
    expect(grabHint(null, nameOf)).toBeNull();
  });
});

describe('grabFromCrate', () => {
  const tried = async (first: 'p2' | 'p14', reply: (id: string) => RoomError | null) => {
    const ids: string[] = [];
    await grabFromCrate(first, async (toy) => {
      ids.push(toy.id);
      return reply(toy.id);
    });
    return ids;
  };

  test('takes the next plane when someone was faster, and stops at the first it gets', async () => {
    expect(await tried('p2', (id) => (id === 'p2' ? { code: 'toy-unavailable' } : null))).toEqual(['p2', 'p3']);
  });

  test('stops at any other refusal, and at the last plane', async () => {
    expect(await tried('p2', () => ({ code: 'hands-full' }))).toEqual(['p2']);
    expect(await tried('p14', () => ({ code: 'toy-unavailable' }))).toEqual(['p14', 'p15']);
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
    extras: DEFAULT_EXTRAS,
    riders: new Map(),
    reactions: null,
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

  test('a ball or a plane never schedules a change, landed or not', () => {
    const at = { at: 'thrown', throw: { from: { x: 0, y: 2, z: 0 }, v: { x: 1, y: 0, z: 0 } }, landing: { at: { x: 1, y: 0, z: 0 }, ms: 500, wet: false }, thrownAt: 1000 } as const;
    const toys: ToyState = { ...state, carried: [{ ...at, toy: { kind: 'ball', id: 'ball' } }, { ...at, toy: { kind: 'plane', id: 'p0' } }] };
    expect(nextChange(toys, 1200)).toBeNull();
    expect(nextChange(toys, 1600)).toBeNull();
    expect([...carriedCards(toys, 1200)]).toEqual([]);
  });
});
