import { DEFAULT_MINUTES, DEFAULT_RULES } from './plan';
import type { RetroState } from './types';

/** The empty room. The server adds players and the facilitator through room events. */
export function initialState(): RetroState {
  return {
    closed: false,
    phase: 'context',
    startedAt: null,
    timer: { kind: 'idle', durationMs: DEFAULT_MINUTES.context * 60_000 },
    facilitator: null,
    players: [],
    purpose: '',
    icebreaker: '',
    plan: { minutes: DEFAULT_MINUTES },
    rules: DEFAULT_RULES,
    moods: {},
    moodsClosed: false,
    previous: [],
    drafts: [],
    revealed: [],
    authorship: {},
    batches: 0,
    pendingSnapshot: { at: null, byAuthor: {} },
    authorsRevealed: false,
    themes: [],
    votes: {},
    votingClosed: false,
    topic: null,
    discussed: [],
    actions: [],
    nextFacilitator: null,
    crystal: null,
    finish: null,
  };
}
