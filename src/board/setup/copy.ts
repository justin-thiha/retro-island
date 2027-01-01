// The setup screen's copy. The heading, steps, foot, start and waiting lines are
// T61's hand-off (art/facilitator/spec.json `setup`), transcribed here because src
// never imports art; copy.test.ts holds them equal. The panels' copy is T63's, from
// the lab's setup panels (art/facilitator/lab.html `setup()`).

import { FACILITATOR_LINK_ADVICE } from '../../facilitator/copy';

export const SETUP_COPY = {
  heading: 'Set up your retro',
  steps: ['Purpose and icebreaker', 'Last retro’s actions', 'Agenda and timings', 'Extras', 'Invite the team'],
  foot: 'Takes about 3 minutes. Do it before the team joins, or while they wander.',
  start: 'Open the island',
  /** Not in the spec: a phone's way on, since it lands on the board. */
  toBoard: 'Go to the board',
  waiting: 'Waiting for the team · {present} here',
  next: 'Next: {step}',
  back: 'Back',
  format: {
    label: 'Format',
    hint: 'The columns everyone writes cards in.',
    locked: 'The format is fixed once the gather starts or a card exists.',
  },
  purpose: {
    label: 'Purpose',
    hint: 'Read out at the campfire. One sentence.',
    placeholder: 'Look back at the last sprint and pick two things to change. Be candid and kind.',
  },
  icebreaker: {
    label: 'Icebreaker',
    hint: 'Optional. A light question to open with.',
    shuffle: 'Shuffle',
  },
  purposeSay: 'Both can be edited later from Edit setup. Players see them on the board at the campfire.',
  previous: {
    label: 'Paste last retro’s actions',
    hint: 'One per line: action | owner | due. Owner and date are optional. The wrap-up export and the notes table paste as they are. Paste the whole notes to bring last retro’s health check too, and how many retros each item has waited.',
    placeholder: 'Write the on-call runbook | Ana | 2026-12-20\nAdd a smoke test to the deploy | Ben\nTry a no-meeting afternoon',
    count: 'Signposts that will go up on the trail: {count}',
    say: 'First retro on this tool? Skip it, and the review stop says it has nothing to review.',
    closed: 'Last retro’s actions can change only before the gather.',
  },
  health: {
    label: 'Team health check',
    hint: 'Optional. Everyone scores each statement 1 to 5 at the campfire.',
    locked: 'The statements are fixed once someone has answered or the campfire is behind you.',
    off: 'Add a health check',
    on: 'On',
    statement: 'Statement {n}',
    up: 'Move statement {n} up',
    down: 'Move statement {n} down',
    remove: 'Remove statement {n}',
    add: 'Five to seven statements. Edit any of them, or add one:',
    invalid: 'A health check needs {min} to {max} statements, each filled in and different.',
    own: '+ Write your own',
    last: 'Last retro’s health check',
    now: 'This retro',
    before: 'Last retro',
    notAsked: 'not asked',
    waiting: 'This retro’s radar joins it here once you close the check.',
    compared: 'The solid line is this retro, the dashed line last retro.',
    radarLast: 'Last retro’s average for each statement, from 1 to 5',
    radarBoth: 'This retro’s average for each statement over last retro’s, from 1 to 5',
  },
  /** spec.json confirm.replaceSignposts. */
  replaceSignposts: {
    text: 'Replace the {count} signposts on the trail? Their done, carry forward and re-scope marks are lost.',
    yes: 'Replace',
    no: 'Keep them',
  },
  agenda: {
    preset: 'Preset',
    presetLabel: '{minutes} min',
    hint: 'Each phase starts its own timer. Timers never move the phase on by themselves.',
    rules: 'Vote rules',
    rulesHint: 'The defaults suit most teams. They lock once the first pebble is down.',
    rulesLocked: 'The vote rules are fixed now that voting has started.',
    fields: {
      pebbles: 'Pebbles each',
      maxOnOneTheme: 'Most on one theme',
      topics: 'Topics on the agenda',
      topicMinutes: 'Minutes per topic',
    },
    invalid: 'Whole numbers only. Most on one theme cannot be more than pebbles each.',
  },
  invite: {
    player: 'Player link',
    copyPlayer: 'Copy player link',
    facilitator: 'Your facilitator link, keep it private',
    facilitatorNote: FACILITATOR_LINK_ADVICE,
    copy: 'Copy',
    email: 'Email it to yourself',
    emailSubject: 'My retro facilitator link',
    copied: 'Copied.',
    copyFailed: 'Copy failed. Select the link and copy it by hand.',
  },
} as const;

export function fill(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const v = values[key];
    if (v === undefined) throw new Error(`setup copy has no value for {${key}}`);
    return String(v);
  });
}
