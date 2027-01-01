import { describe, expect, test } from 'vitest';
import type { CardId, PlayerId } from '../retro/types';
import { DEFAULT_EXTRAS } from '../toys/extras';
import { spotAt } from '../toys/model';
import { heldBy, ToyStore } from './toys';

const A = 'player000001' as PlayerId;
const OFF = { ...DEFAULT_EXTRAS, grab: false };
const card = (id: string) => ({ kind: 'card', id: id as CardId }) as const;

describe('ToyStore', () => {
  test('starts unknown, then holds exactly the last frame', () => {
    const store = new ToyStore();
    let calls = 0;
    store.subscribe(() => calls++);
    expect(store.get()).toEqual({ extras: null, carried: [], riders: new Map(), reactions: null });
    store.receive({ type: 'toys', extras: DEFAULT_EXTRAS, carried: [{ at: 'held', toy: card('card00000001'), holder: A }] }, 0);
    expect(heldBy(store.get(), A)).toEqual(card('card00000001'));
    store.receive({ type: 'toys', extras: OFF, carried: [] }, 10);
    expect(store.get()).toEqual({ extras: OFF, carried: [], riders: new Map(), reactions: null });
    expect(heldBy(store.get(), A)).toBeNull();
    expect(calls).toBe(2);
  });

  test("a throw's elapsed time moves its release onto this client's clock", () => {
    const store = new ToyStore();
    const land = { x: 3, y: 1, z: 0 };
    store.receive(
      { type: 'toys', extras: DEFAULT_EXTRAS, carried: [{ at: 'thrown', toy: card('card00000002'), from: { x: 0, y: 2, z: 0 }, v: { x: 3, y: 2, z: 0 }, land, flightMs: 600, wet: false, elapsed: 200 }] },
      5000,
    );
    const [c] = store.get().carried;
    expect(c).toMatchObject({ at: 'thrown', thrownAt: 4800, landing: { at: land, ms: 600, wet: false } });
    expect(spotAt(c!, 5399).at).toBe('air');
    expect(spotAt(c!, 5400)).toEqual({ at: 'ground', point: land });
  });

  test('riders arrive as a rider to mount map, and an older frame without them means nobody rides', () => {
    const store = new ToyStore();
    const B = 'player000002' as PlayerId;
    store.receive({ type: 'toys', extras: DEFAULT_EXTRAS, carried: [], riders: [{ rider: B, mount: A }] }, 0);
    expect(store.get().riders.get(B)).toBe(A);
    store.receive({ type: 'toys', extras: DEFAULT_EXTRAS, carried: [] }, 1);
    expect(store.get().riders.size).toBe(0);
  });

  test("the board's reaction totals follow the frame, and one without them means there are none", () => {
    const store = new ToyStore();
    const reactionCounts = { target: { kind: 'crystal', card: 'card00000001' as CardId }, counts: { clap: 2 } } as const;
    store.receive({ type: 'toys', extras: DEFAULT_EXTRAS, carried: [], reactionCounts }, 0);
    expect(store.get().reactions).toEqual(reactionCounts);
    store.receive({ type: 'toys', extras: DEFAULT_EXTRAS, carried: [] }, 1);
    expect(store.get().reactions).toBeNull();
  });
});
