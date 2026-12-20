// The setup screen's copy. The heading, steps, foot, start and waiting lines are
// T61's hand-off (art/facilitator/spec.json `setup`), transcribed here because src
// never imports art; copy.test.ts holds them equal. The panels' copy is T63's, from
// the lab's setup panels (art/facilitator/lab.html `setup()`).

export const SETUP_COPY = {
  heading: 'Set up your retro',
  steps: ['Purpose and icebreaker', 'Last retro’s actions', 'Agenda and timings', 'Extras', 'Invite the team'],
  foot: 'Takes about 3 minutes. Do it before the team joins, or while they wander.',
  start: 'Open the island',
  waiting: 'Waiting for the team · {present} here',
  next: 'Next: {step}',
  back: 'Back',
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
    hint: 'One per line: action | owner | due. Owner and date are optional. The wrap-up export and the notes table paste as they are.',
    placeholder: 'Write the on-call runbook | Ana | 2026-12-20\nAdd a smoke test to the deploy | Ben\nTry a no-meeting afternoon',
    count: 'Signposts that will go up on the trail: {count}',
    say: 'First retro on this tool? Skip it, and the review stop says it has nothing to review.',
    closed: 'Last retro’s actions can change only before the gather.',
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
    facilitatorNote: 'It brings you back to these controls from any browser. Anyone with it can run the retro.',
    copy: 'Copy',
    email: 'Email it to yourself',
    emailSubject: 'My retro facilitator link',
    copied: 'Copied.',
    copyFailed: 'Copy failed. Select the link and copy it by hand.',
  },
} as const;

/** The steps this build shows. Extras is T67's: it owns the extras set and its switches. */
export const SHOWN_STEPS: readonly string[] = SETUP_COPY.steps.filter((s) => s !== 'Extras');

export function fill(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const v = values[key];
    if (v === undefined) throw new Error(`setup copy has no value for {${key}}`);
    return String(v);
  });
}
