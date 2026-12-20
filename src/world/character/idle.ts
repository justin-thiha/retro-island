import { ACT_GAP, IDLE } from './preset';

export type ActName = keyof typeof IDLE.acts;
export type Rng = () => number;

export type IdleEvent = { readonly kind: 'act'; readonly name: ActName; readonly mirror: boolean } | { readonly kind: 'blink' };

interface Playing {
  readonly name: ActName;
  readonly left: number;
}

export type IdleState =
  | { readonly kind: 'moving' }
  | { readonly kind: 'standing'; readonly act: Playing | null; readonly untilAct: number; readonly untilBlink: number };

export const ACTS = Object.keys(IDLE.acts) as ActName[];
/** Acts that lower the blinds; an additive blink on top would push a blind past its frame. */
const BLINDS_DOWN: ReadonlySet<ActName> = new Set(['daydream', 'wiggle']);
const TOTAL_WEIGHT = ACTS.reduce((sum, a) => sum + IDLE.acts[a].weight, 0);
const [BLINK_MIN, BLINK_MAX] = IDLE.blink.intervalSeconds as [number, number];

export const MOVING: IdleState = { kind: 'moving' };

const uniform = (rng: Rng, a: number, b: number) => a + (b - a) * rng();

function pickAct(rng: Rng): ActName {
  let r = rng() * TOTAL_WEIGHT;
  for (const a of ACTS) if ((r -= IDLE.acts[a].weight) < 0) return a;
  return ACTS[0]!;
}

const nextBlink = (rng: Rng) =>
  rng() < IDLE.blink.doubleBlinkChance ? IDLE.blink.doubleBlinkGapSeconds : uniform(rng, BLINK_MIN, BLINK_MAX);

/**
 * Advances one character's idle schedule by dt seconds. While it is not standing the schedule is
 * dropped, so acts never start mid-walk and a character that stops starts a fresh schedule.
 */
export function stepIdle(state: IdleState, dt: number, rng: Rng, standing: boolean): { state: IdleState; events: IdleEvent[] } {
  if (!standing) return { state: MOVING, events: [] };
  if (state.kind === 'moving') {
    return {
      state: { kind: 'standing', act: null, untilAct: uniform(rng, 1, 4), untilBlink: uniform(rng, BLINK_MIN, BLINK_MAX) },
      events: [],
    };
  }
  const events: IdleEvent[] = [];
  let { act, untilAct, untilBlink } = state;

  if (act) {
    const left = act.left - dt;
    if (left <= 0) {
      act = null;
      untilAct = ACT_GAP * uniform(rng, 0.6, 1.4);
    } else act = { name: act.name, left };
  } else if ((untilAct -= dt) <= 0) {
    const name = pickAct(rng);
    act = { name, left: IDLE.acts[name].seconds };
    events.push({ kind: 'act', name, mirror: IDLE.acts[name].sided && rng() < 0.5 });
  }

  if ((untilBlink -= dt) <= 0) {
    if (!act || !BLINDS_DOWN.has(act.name)) events.push({ kind: 'blink' });
    untilBlink = nextBlink(rng);
  }
  return { state: { kind: 'standing', act, untilAct, untilBlink }, events };
}

/** mulberry32: a small seeded generator, so each character draws its own independent sequence. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
