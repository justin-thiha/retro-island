// The retro's time plan and vote rules: the defaults, the 45, 60 and 90 minute
// presets, and the bounds agenda/set and rules/set accept. Pure data, shared by
// the reducer and the setup screen. "Agenda" in agenda.ts is the vote's topic list;
// this module never uses the word for the time plan.

import { OPEN_PHASES, type PhaseMinutes, type RetroState, type VoteRules } from './types';

export const PRESET_LENGTHS = [45, 60, 90] as const;
export type PresetLength = (typeof PRESET_LENGTHS)[number];

/** Each preset sums to its length. 60 is the plan every retro ran before setup existed. */
export const PLAN_PRESETS: Readonly<Record<PresetLength, PhaseMinutes>> = {
  45: { context: 4, review: 4, gather: 8, cluster: 7, vote: 14, actions: 8 },
  60: { context: 5, review: 5, gather: 10, cluster: 10, vote: 20, actions: 10 },
  90: { context: 7, review: 8, gather: 15, cluster: 15, vote: 30, actions: 15 },
};

export const DEFAULT_MINUTES: PhaseMinutes = PLAN_PRESETS[60];

export const DEFAULT_RULES: VoteRules = {
  pebbles: 3,
  maxOnOneTheme: 3,
  topics: 3,
  topicMinutes: 6,
};

/**
 * rules/set's lock: once any pebble is down or voting has closed, the rules stay as they
 * are, stepping back from the vote included. The reducer refuses on it and the view carries it.
 */
export function rulesLocked(s: Pick<RetroState, 'votingClosed' | 'votes'>): boolean {
  return s.votingClosed || Object.values(s.votes).some((list) => list.length > 0);
}

/** Inclusive bounds, whole numbers only. maxOnOneTheme is also at most pebbles. */
export const PLAN_BOUNDS = {
  phaseMinutes: { min: 1, max: 60 },
  pebbles: { min: 1, max: 10 },
  maxOnOneTheme: { min: 1, max: 10 },
  topics: { min: 1, max: 10 },
  topicMinutes: { min: 1, max: 30 },
} as const;

const within = (n: number, b: { readonly min: number; readonly max: number }) => Number.isInteger(n) && n >= b.min && n <= b.max;

export function validMinutes(m: PhaseMinutes): boolean {
  return OPEN_PHASES.every((p) => within(m[p], PLAN_BOUNDS.phaseMinutes));
}

export function validRules(r: VoteRules): boolean {
  return (
    within(r.pebbles, PLAN_BOUNDS.pebbles) &&
    within(r.maxOnOneTheme, PLAN_BOUNDS.maxOnOneTheme) &&
    r.maxOnOneTheme <= r.pebbles &&
    within(r.topics, PLAN_BOUNDS.topics) &&
    within(r.topicMinutes, PLAN_BOUNDS.topicMinutes)
  );
}

export const totalMinutes = (m: PhaseMinutes): number => OPEN_PHASES.reduce((sum, p) => sum + m[p], 0);

/** The preset this plan matches exactly, or null for a plan set phase by phase. */
export function presetOf(m: PhaseMinutes): PresetLength | null {
  return PRESET_LENGTHS.find((len) => OPEN_PHASES.every((p) => PLAN_PRESETS[len][p] === m[p])) ?? null;
}
