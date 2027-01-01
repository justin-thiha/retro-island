import type { NotesStatement } from '../../retro/notes';
import { SCORES } from '../../retro/types';

/** The radar's box is 2 * HALF each way, its outer ring (a 5) at RADIUS. */
export const HALF = 120;
export const RADIUS = 96;
const TOP_SCORE = SCORES.length;

export interface Spot {
  readonly x: number;
  readonly y: number;
}

/** A point `score` out along axis `i` of `n`. The first axis points up and the rest follow clockwise. */
export function spot(i: number, n: number, score: number): Spot {
  const a = (i / n) * 2 * Math.PI - Math.PI / 2;
  const r = (score / TOP_SCORE) * RADIUS;
  return { x: Math.cos(a) * r, y: Math.sin(a) * r };
}

const at = ({ x, y }: Spot) => `${x.toFixed(1)} ${y.toFixed(1)}`;

export const ring = (n: number, score: number): string => `M${Array.from({ length: n }, (_, i) => at(spot(i, n, score))).join('L')}Z`;

/** One average per axis, null where too few answered. */
export type Series = readonly (number | null)[];

export const averages = (rows: readonly (NotesStatement | null)[]): Series => rows.map((r) => (r === null || r.total === 'too few' ? null : r.total.sum / r.total.n));

/**
 * The line through a series. An axis with no total breaks it, so the line never passes a value nobody was
 * given; only a whole outline is closed, and so filled.
 */
export function outline(series: Series): { readonly d: string; readonly whole: boolean } {
  const n = series.length;
  const whole = series.every((v) => v !== null);
  if (whole) return { d: `M${series.map((v, i) => at(spot(i, n, v))).join('L')}Z`, whole };
  const d = series
    .map((v, i) => {
      const next = series[(i + 1) % n] ?? null;
      return v === null || next === null ? '' : `M${at(spot(i, n, v))}L${at(spot((i + 1) % n, n, next))}`;
    })
    .join('');
  return { d, whole };
}

export interface Compared {
  readonly text: string;
  readonly now: NotesStatement | null;
  readonly last: NotesStatement | null;
}

const key = (s: NotesStatement) => s.text.toLowerCase();

/** This retro's statements in order, each beside last retro's of the same words, then the ones only last retro had. */
export function compare(now: readonly NotesStatement[], last: readonly NotesStatement[]): readonly Compared[] {
  const before = new Map(last.map((s) => [key(s), s]));
  const kept = new Set(now.map(key));
  return [
    ...now.map((s) => ({ text: s.text, now: s, last: before.get(key(s)) ?? null })),
    ...last.filter((s) => !kept.has(key(s))).map((s) => ({ text: s.text, now: null, last: s })),
  ];
}
