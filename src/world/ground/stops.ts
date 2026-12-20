// The six trail stops and the phases each one hosts. No three.js import: the room
// server reads PHASE_STOP to answer gather.

import type { Phase } from '../../retro/types';

export const STOP_ORDER = ['fire', 'signs', 'meadow', 'stack', 'ridge', 'summit'] as const;
export type StopId = (typeof STOP_ORDER)[number];

export interface Stop {
  readonly x: number;
  readonly z: number;
  readonly r: number;
}

export const STOPS: Readonly<Record<StopId, Stop>> = {
  fire: { x: -55, z: 55, r: 10 },
  signs: { x: -32, z: 36, r: 8 },
  meadow: { x: -6, z: 14, r: 17 },
  stack: { x: 16, z: -8, r: 10 },
  ridge: { x: 31, z: -26, r: 11 },
  summit: { x: 46, z: -46, r: 8 },
};

/** How copy names each stop. */
export const STOP_LABEL: Readonly<Record<StopId, string>> = {
  fire: 'the campfire',
  signs: 'the signposts',
  meadow: 'the meadow',
  stack: 'the stacking ground',
  ridge: 'the ridge',
  summit: 'the summit',
};

export const PHASE_STOP: Readonly<Record<Phase, StopId>> = {
  context: 'fire',
  review: 'signs',
  gather: 'meadow',
  cluster: 'stack',
  vote: 'ridge',
  actions: 'summit',
  done: 'summit',
};

export function isStopId(value: string): value is StopId {
  return (STOP_ORDER as readonly string[]).includes(value);
}
