// The one way state changes: fixed gates in a fixed order, then the event's row
// from the registry, then the caps on what came out. No rule logic lives here.

import { overfull, RULES, type ActorFor, type Rule } from './rules';
import type {
  Actor,
  Ctx,
  EventOf,
  EventType,
  Rejection,
  Result,
  RetroEvent,
  RetroState,
} from './types';

/**
 * Apply one event. On rejection the state is unchanged and the rejection goes to
 * the sender only. Never mutates `state`; reads time, ids and randomness only from `ctx`.
 */
export function reduce(
  state: RetroState,
  event: RetroEvent,
  actor: Actor,
  ctx: Ctx,
): Result<RetroState, Rejection> {
  return step(state, event, actor, ctx);
}

function step<K extends EventType>(
  state: RetroState,
  event: EventOf<K>,
  actor: Actor,
  ctx: Ctx,
): Result<RetroState, Rejection> {
  // Gate order is part of the contract: a removed or unknown actor learns nothing
  // about phase or rule state from the rejection it gets.
  if (state.closed) return { ok: false, error: { code: 'room-closed' } };
  if (
    actor.kind === 'player' &&
    !state.players.some((p) => p.id === actor.id && p.status !== 'removed')
  ) {
    return { ok: false, error: { code: 'not-a-player' } };
  }
  const rule: Rule<K> = RULES[event.type];
  if (rule.who === 'facilitator' && actor.kind === 'player' && state.facilitator !== actor.id) {
    return { ok: false, error: { code: 'not-facilitator' } };
  }
  if (!fits(rule, actor)) return { ok: false, error: { code: 'wrong-actor' } };
  if (!rule.phases.includes(state.phase)) {
    return { ok: false, error: { code: 'wrong-phase', opensIn: rule.phases } };
  }
  const out = rule.run(state, event, actor, ctx);
  const full = out.ok ? overfull(state, out.value, actor) : null;
  return full === null ? out : { ok: false, error: full };
}

/** Room events come only from the room; player events only from a player. */
function fits<K extends EventType>(rule: Rule<K>, actor: Actor): actor is ActorFor<K> {
  return (rule.who === 'room') === (actor.kind === 'room');
}
