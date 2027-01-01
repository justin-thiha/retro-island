// Which motions a change of view starts. The board reads this too, so nothing here may load React, three or GSAP.

import motion from '../../../art/motion/motion.json';
import { MAX_LOGS } from '../../board/campfire';
import { revealPlan, WOBBLE_MS } from '../../board/phases/gather/monolith';
import type { ColumnId } from '../../retro/formats';
import type { PlayerView } from '../../retro/project';
import { isPlantedTodo } from '../../retro/rules';
import type { ActionId, CardId, DraftId, PrevId, PrevStatus, ThemeId } from '../../retro/types';

/** What names the drawn thing each kind moves. The numbers count alike things within their group. */
interface Names {
  land: readonly [ColumnId, number] | readonly [DraftId];
  flip: readonly [CardId];
  settle: readonly [ThemeId, number];
  grow: readonly [CardId];
  unfurl: readonly [ActionId];
  topple: readonly [PrevId];
  carry: readonly [PrevId];
  catch: readonly [number];
}

export type MotionKind = keyof Names;
export type MotionKey = `${MotionKind}:${string}`;

/** The ones Low keeps. */
export const MEANINGFUL: ReadonlySet<MotionKind> = new Set<MotionKind>(['land', 'flip', 'settle']);

export const DURATION_MS: Readonly<Record<MotionKind, number>> = {
  land: 540,
  flip: motion.reveal.flipMs + WOBBLE_MS,
  settle: 440,
  grow: 460,
  unfurl: 580,
  topple: 560,
  carry: 560,
  catch: 560,
};

export interface Motion {
  readonly key: MotionKey;
  readonly kind: MotionKind;
  readonly delayMs: number;
}

export const motionKey = <K extends MotionKind>(kind: K, ...name: Names[K]): MotionKey => `${kind}:${name.join(':')}`;

/** The key of each of a list of alike things, given the group each one belongs to. */
export function numberedKeys<G extends ColumnId | ThemeId>(groups: readonly G[], key: (group: G, n: number) => MotionKey): readonly MotionKey[] {
  const seen = new Map<G, number>();
  return groups.map((group) => {
    const n = seen.get(group) ?? 0;
    seen.set(group, n + 1);
    return key(group, n);
  });
}

const upTo = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);

function lands(prev: PlayerView, next: PlayerView): MotionKey[] {
  const held = new Set<string>(prev.myCards.map((c) => c.ref.id));
  return [
    ...next.format.columns.flatMap(({ id }) => upTo(prev.pending[id] ?? 0, next.pending[id] ?? 0).map((n) => motionKey('land', id, n))),
    ...next.myCards.flatMap(({ ref }) => (ref.kind === 'draft' && !held.has(ref.id) ? [motionKey('land', ref.id)] : [])),
  ];
}

function flips(prev: PlayerView, next: PlayerView): Motion[] {
  if (next.batches <= prev.batches) return [];
  const shown = new Set(prev.cards.map((c) => c.id));
  const batch = next.cards.filter((c) => !shown.has(c.id));
  return revealPlan(batch, next.format.columns, motion.reveal).map(({ id, delayMs }) => ({ key: motionKey('flip', id), kind: 'flip', delayMs }));
}

function settles(prev: PlayerView, next: PlayerView): MotionKey[] {
  const [was, now] = [prev.votes, next.votes];
  if (was.kind !== 'open' || now.kind !== 'open') return [];
  const on = (mine: readonly ThemeId[], theme: ThemeId) => mine.filter((t) => t === theme).length;
  return next.themes.flatMap(({ id }) => upTo(on(was.mine, id), on(now.mine, id)).map((k) => motionKey('settle', id, k)));
}

function grows(prev: PlayerView, next: PlayerView): MotionKey[] {
  const was = new Map(prev.cards.map((c) => [c.id, c.theme]));
  return next.cards.filter((c) => c.theme !== null && was.has(c.id) && was.get(c.id) !== c.theme).map((c) => motionKey('grow', c.id));
}

function unfurls(prev: PlayerView, next: PlayerView): MotionKey[] {
  const flying = new Set(prev.actions.filter(isPlantedTodo).map((a) => a.id));
  return next.actions.filter((a) => isPlantedTodo(a) && !flying.has(a.id)).map((a) => motionKey('unfurl', a.id));
}

function marked(prev: PlayerView, next: PlayerView, status: PrevStatus['kind']): PrevId[] {
  const was = new Map(prev.previous.map((p) => [p.id, p.status.kind]));
  return next.previous.filter((p) => p.status.kind === status && was.has(p.id) && was.get(p.id) !== status).map((p) => p.id);
}

function catches(prev: PlayerView, next: PlayerView): MotionKey[] {
  if (prev.mood.kind !== 'open' || next.mood.kind !== 'open') return [];
  return upTo(prev.mood.logged, Math.min(next.mood.logged, MAX_LOGS)).map((k) => motionKey('catch', k));
}

/** Whether `view` has undone what a motion says. A card that is revealed or moves has not. Closing the vote has, as every pebble then falls anew. A block, a cube and a log are only ever drawn while they are there. */
export function undone(key: MotionKey, view: PlayerView): boolean {
  const [kind, name, n] = key.split(':') as [MotionKind, string, string?];
  switch (kind) {
    case 'settle':
      return view.votes.kind !== 'open' || view.votes.mine.filter((t) => t === name).length <= Number(n);
    case 'grow':
      return !view.cards.some((c) => c.id === name && c.theme !== null);
    case 'unfurl':
      return !view.actions.some((a) => a.id === name && isPlantedTodo(a));
    case 'topple':
    case 'carry':
      return view.previous.find((p) => p.id === name)?.status.kind !== (kind === 'topple' ? 'done' : 'carried');
    case 'land':
    case 'flip':
    case 'catch':
      return false;
  }
}

/**
 * The motions between two views. The first view (`prev` null) is where the viewer came in, so it starts none.
 * Blocks that arrive in one step land together and a batch flips in the order the server sent it, so neither says who wrote what (D5).
 */
export function motions(prev: PlayerView | null, next: PlayerView): readonly Motion[] {
  if (prev === null) return [];
  const now = (kind: MotionKind, keys: readonly MotionKey[]) => keys.map((key): Motion => ({ key, kind, delayMs: 0 }));
  return [
    ...now('land', lands(prev, next)),
    ...flips(prev, next),
    ...now('settle', settles(prev, next)),
    ...now('grow', grows(prev, next)),
    ...now('unfurl', unfurls(prev, next)),
    ...now('topple', marked(prev, next, 'done').map((id) => motionKey('topple', id))),
    ...now('carry', marked(prev, next, 'carried').map((id) => motionKey('carry', id))),
    ...now('catch', catches(prev, next)),
  ];
}
