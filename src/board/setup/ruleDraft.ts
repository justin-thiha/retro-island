import type { VoteRules } from '../../retro/types';

/** The vote rules as typed, one string per field, before they parse. */
export type RuleDraft = Record<keyof VoteRules, string>;

/** Most on one theme equal to pebbles means no cap; changing pebbles keeps it so. */
export function withRule(d: RuleDraft, k: keyof VoteRules, value: string): RuleDraft {
  const uncapped = k === 'pebbles' && d.maxOnOneTheme === d.pebbles;
  return { ...d, [k]: value, ...(uncapped ? { maxOnOneTheme: value } : {}) };
}
