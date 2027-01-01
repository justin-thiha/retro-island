import type { Histogram, MoodView } from '../retro/project';
import { MOODS, type Mood } from '../retro/types';
import type { Point } from './scene/fly';

/** As many logs as the world's fire draws. */
export const MAX_LOGS = 24;

/** 0 to 1: logged over everyone. 1 is a full blaze. A removed player's mood stays, so logged can exceed everyone. */
export function blaze(logged: number, everyone: number): number {
  return everyone > 0 ? Math.min(1, logged / everyone) : 0;
}

const total = (histogram: Histogram) => histogram.reduce((a, b) => a + b, 0);

/**
 * The stack each drawn log goes to, by slot. A shuffle seeded by the counts alone, so every client sees
 * the same stacks and a slot (which follows arrival) says nothing about a mood.
 */
export function stacks(histogram: Histogram): readonly Mood[] {
  const each = MOODS.flatMap((m) => Array<Mood>(histogram[m]).fill(m));
  const drawn = Math.min(each.length, MAX_LOGS);
  const to = Array.from({ length: drawn }, (_, i) => each[Math.floor((i * each.length) / drawn)]!);
  let seed = histogram.reduce((h, n) => (Math.imul(h, 31) + n) >>> 0, 7);
  for (let i = to.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((seed / 2 ** 32) * (i + 1));
    [to[i], to[j]] = [to[j]!, to[i]!];
  }
  return to;
}

/** What this client's fire shows. A log is a slot number; which mood or player is behind it is never known. */
export interface Fire {
  /** Moods logged, or null when the check closed without a histogram before this client saw a count. */
  readonly logged: number | null;
  readonly mine: Mood | null;
  /** The slot this client moves when its own mood changes. */
  readonly slot: number | null;
}

export const drawnLogs = (fire: Fire): number => Math.min(fire.logged ?? 0, MAX_LOGS);

/**
 * The fire after a view. `seen` is the last count an open check sent this client, for a close that sends none.
 * Returns `was` itself when nothing changed.
 */
export function nextFire(was: Fire | null, mood: MoodView, seen: number | null = null): Fire {
  const sent = mood.kind === 'open' ? mood.logged : mood.histogram && total(mood.histogram);
  const logged = sent ?? seen;
  if (was && was.logged === logged && was.mine === mood.mine) return was;
  const next: Fire = { logged, mine: mood.mine, slot: null };
  return mood.mine === null ? next : { ...next, slot: was?.slot ?? Math.max(0, drawnLogs(next) - 1) };
}

/** The slots that fly in between two fires: every new log, and this client's own when its mood changed. */
export function flying(was: Fire, now: Fire): readonly number[] {
  const slots = Array.from({ length: drawnLogs(now) }, (_, slot) => slot);
  return slots.filter((slot) => slot >= drawnLogs(was) || (slot === now.slot && now.mine !== was.mine));
}

/** Where every log this client did not toss starts from, above the fire. One point for all of them (D5). */
export const ELSEWHERE: Point = { x: 0, y: -700 };

/** Where a log flies in from: the client's own from where it let go, any other from the one shared point. */
export const startOf = (fire: Fire, slot: number, tossedFrom: Point | null): Point => (slot === fire.slot && tossedFrom) || ELSEWHERE;

const ROW = [2, 3, 1, 4, 0, 5];

/** Where a log lies on the open fire, in px from the bottom centre of the stage, and its tilt in degrees. */
export function pile(slot: number): { readonly x: number; readonly y: number; readonly tilt: number } {
  const layer = Math.floor(slot / ROW.length);
  const k = ROW[slot % ROW.length]!;
  return { x: (k - 2.5) * 27 + (layer % 2) * 13, y: -40 - layer * 17, tilt: (k % 2 ? 1 : -1) * (10 + k * 3) };
}
