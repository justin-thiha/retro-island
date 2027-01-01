// Plain words for every reason the room can refuse a request. Typed as a Record
// over every code, so a new rejection fails to compile until it has a message.

import type { RoomError } from '../net/retroRoom';
import { LIMITS } from '../retro/rules';
import { PHASE_INFO } from './phases';

type Code = RoomError['code'];
type Of<K extends Code> = Extract<RoomError, { code: K }>;

const list = (items: readonly string[]) =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

const MESSAGES: { readonly [K in Code]: string | ((e: Of<K>) => string) } = {
  'room-closed': 'This retro is closed.',
  'not-a-player': 'You are not in this room any more. Reload to join again.',
  'wrong-actor': 'Only the room server can do that.',
  'not-facilitator': 'Only the facilitator can do that.',
  'wrong-phase': (e) =>
    e.opensIn.length === 0
      ? 'That is not open in this phase.'
      : `That opens in ${list(e.opensIn.map((p) => PHASE_INFO[p].label))}.`,
  'no-next-phase': 'This is the last phase. Finish the retro from the command bar.',
  'no-previous-phase': 'This is the first phase.',
  'invalid-text': 'That text is empty or too long.',
  'invalid-date': 'A due date must be a calendar date.',
  'invalid-duration': 'A time must be a whole number of minutes above zero.',
  'no-such-card': 'That card is no longer there.',
  'card-locked': 'Revealed cards are locked until the facilitator reveals who wrote them.',
  'no-such-theme': 'That theme is no longer there.',
  'no-such-action': 'That flag is no longer there.',
  'no-such-previous': 'That signpost is no longer there.',
  'no-such-player': 'That person is not in the room.',
  'nothing-to-reveal': 'There are no pending cards to reveal.',
  'no-batch-yet': 'Reveal at least one batch of cards before revealing who wrote them.',
  'batch-too-small': `A batch needs at least ${LIMITS.revealMinCards} cards from ${LIMITS.revealMinAuthors} people.`,
  'pebbles-spent': 'All your pebbles are down. Take one back first.',
  'theme-capped': 'You already have the most pebbles allowed on that theme.',
  'rules-locked': 'The vote rules are fixed once anyone has dropped a pebble.',
  'invalid-rules': 'Those vote rules are out of range.',
  'format-locked': 'The format is fixed once anyone has written a card.',
  'no-such-column': 'This retro has no such column. Reload the page to see its columns.',
  'no-pebble-there': 'You have no pebble on that theme.',
  'moods-closed': 'The mood check has closed.',
  'answers-closed': 'The facilitator has closed those answers.',
  'health-locked': 'The health check’s statements are fixed once someone has answered.',
  'invalid-statements': 'A health check needs five to seven different statements.',
  'no-such-statement': 'That statement is no longer in the health check.',
  'voting-closed': 'Voting has closed.',
  'voting-open': 'Close voting before starting a topic.',
  'owner-not-present': 'That person is not in the room now, so they cannot be picked as the owner.',
  'nobody-to-pick': 'Nobody else is here to pick.',
  'timer-state': 'The timer had already changed. Try again.',
  'no-topic': 'No topic is running.',
  'room-full': `The room is full at ${LIMITS.players} people.`,
  'colour-taken': 'Someone already has that colour.',
  removed: 'The facilitator removed you from this room.',
  'self-target': 'Pick someone other than yourself.',
  'too-many-previous': `At most ${LIMITS.previous} signposts fit.`,
  'too-many-cards': `One person can have at most ${LIMITS.cardsEach} cards here, and you have reached that.`,
  'too-many-themes': `A retro holds at most ${LIMITS.themes} themes. Merge some to make room.`,
  'too-many-actions': `A retro holds at most ${LIMITS.actions} flags and insights. Remove some in Agree actions to make room.`,
  malformed: 'The room could not read that request. Reload the page.',
  'toys-off': 'The facilitator has switched that extra off.',
  'toy-unavailable': 'Someone else has that.',
  'hands-full': 'You are already holding something.',
  'not-holding': 'You are not holding anything.',
  'bad-throw': 'That throw did not go through. Try again.',
  'player-unavailable': 'They cannot be picked up right now: they are busy, out of reach, or just landed.',
  'not-carrying': 'That person is not on top of your stack.',
  'too-soon': 'One reaction a second is the limit.',
  offline: 'Not connected to the room. Try again when it reconnects.',
  'too-large': 'That is too long to send.',
};

export function rejectionText(e: RoomError): string {
  const m = MESSAGES[e.code] as string | ((e: RoomError) => string);
  return typeof m === 'string' ? m : m(e);
}
