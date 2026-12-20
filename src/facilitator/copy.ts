// The command bar's copy, transcribed from T61's hand-off (art/facilitator/spec.json:
// layouts.commandBar, roomTools, irreversible, confirm and the phase labels), because
// src never imports art. copy.test.ts holds every string here equal to the spec. The
// per-phase run sheet copy (say, checks, pulse, primary) is T62's, in src/retro/runsheet.ts.
// Strings marked "not in the spec" cover a dock control the spec does not draw.

import type { Phase } from '../retro/types';

export const BAR_COPY = {
  strip: {
    phase: '{n}. {phaseLabel}',
    pause: 'Pause',
    extend: '+1',
    next: 'Next →',
    more: 'More ▴',
    less: 'Less ▾',
  },
  /** Not in the spec: the strip's timer button while the phase timer is idle or paused. */
  timerIdle: 'Start',
  timerPaused: 'Resume',
  drawer: {
    sayHeading: 'What to do now',
    roomHeading: 'Room',
  },
  toast: {
    ready: '✓ {readyLine}',
    readyButton: 'Go to {nextLabel}',
  },
  pill: {
    consoleOpen: 'Console open in another tab',
    expand: 'Expand',
    goToConsole: 'Go to console',
  },
  pickChooser: 'Tied for the last place. Pick one:',
  tools: {
    openConsole: 'Open console',
    back: 'Back to {prevLabel}',
    people: 'People {present}',
    peopleMenu: ['Hand over facilitator', 'Remove…'],
    timerLength: 'Set timer',
    gather: 'Gather everyone',
    editSetup: 'Edit setup',
    extras: 'Extras',
    revealAuthors: 'Reveal authors…',
    closeRoom: 'Close room…',
    downloadNotes: 'Download notes',
  },
  irreversible: {
    'authors/reveal':
      "Cannot be undone. Every revealed card shows its writer's initials and colour, and so does every card revealed after.",
    'room/close': 'Cannot be undone. The room and everything in it is wiped for everyone.',
    'player/remove': 'Cannot be undone. They cannot rejoin this room.',
    'cards/reveal': 'Cannot be undone. Cards turn face up, shuffled and unattributed.',
  },
  confirm: {
    advanceNotReady: { text: '{notReady} Move on anyway?', yes: 'Move on anyway', no: 'Stay' },
    back: {
      text: "Go back to {prevLabel}? This phase's timer starts again.",
      topicRunning: 'The topic on now ends and counts as discussed.',
      yes: 'Go back',
      no: 'Stay',
    },
    finish: {
      text: 'Finish the retro? Cannot be undone. The board turns read-only for everyone and the notes print at the summit.',
      field: 'Notes header',
      fieldHint: 'Printed at the top of the notes, for example the team and the date.',
      yes: 'Finish retro',
      no: 'Not yet',
    },
    revealAuthors: {
      text: 'Reveal authors? Cannot be undone. Everyone sees initials and colours on every revealed card, including cards revealed later.',
      yes: 'Reveal authors',
      no: 'Cancel',
    },
    closeRoom: {
      text: 'Close the room? Cannot be undone. It ends the retro for everyone and wipes the room. Download the notes first.',
      yes: 'Close room',
      no: 'Cancel',
    },
    removePlayer: {
      text: 'Remove {name}? Cannot be undone: they leave the island and cannot rejoin this room. Their cards, mood and pebbles stay, so what they already gave still counts.',
      yes: 'Remove',
      no: 'Cancel',
    },
    revealAnyway: {
      text: 'A reveal normally needs {revealMinCards} cards from {revealMinAuthors} people. A smaller one is easier to trace to its writer. Reveal anyway?',
      yes: 'Reveal anyway',
      no: 'Wait for more',
    },
  },
  /** Not in the spec: the drawer's own tools for controls the dock had and the spec draws nowhere. */
  extra: {
    minutes: 'Minutes',
    setTimer: 'Set',
    grabbingOn: 'Grabbing is on: turn it off',
    grabbingOff: 'Grabbing is off: turn it on',
    grabbingMissing: 'This room server does not support grabbing.',
    nobody: 'Nobody else is here yet.',
    copyExport: 'Copy export',
    downloadReport: 'Download report',
    copyNotes: 'Copy notes',
    copied: 'Copied',
    selected: 'Selected, press Ctrl+C',
    nobodyToPick: 'Nobody else is here to pick.',
    revealWaiting: 'Reveal waiting cards: {waiting}',
  },
  /** spec phases.<id>.label. They equal PHASE_INFO's labels except done, which the spec calls Finished. */
  phases: {
    context: 'Set the context',
    review: 'Review previous actions',
    gather: 'Gather reflections',
    cluster: 'Cluster and clarify',
    vote: 'Vote and discuss',
    actions: 'Agree actions',
    done: 'Finished',
  } satisfies Record<Phase, string>,
} as const;

/** T78's console copy, transcribed from spec.json layouts.console, roomTools.gather.consoleLabel and the phase stops. */
export const CONSOLE_COPY = {
  chrome: {
    tab: 'Retro console',
    islandTab: 'Retro Island',
    hint: 'Second tab or screen. The island runs in the other tab.',
  },
  agenda: {
    heading: 'Agenda, {minutes} min',
    over: 'Running {minutes} min over. Started {time}.',
    under: 'Running {minutes} min under. Started {time}.',
    onTime: 'On time. Started {time}.',
    islandThumb: 'Island: you are at the {stop}',
  },
  stepOf: 'Step {n} of {of}',
  timer: ['Pause', '+1', '+5'],
  room: {
    heading: 'Room, {present} here',
    more: 'and {count} more',
    personMenu: '⋯',
  },
  feed: {
    joined: '{name} joined',
    left: '{name} left',
    moods: '{logged} of {everyone} moods logged',
    cards: 'Cards written: {written}',
  },
  gather: 'Gather everyone at the {stop}',
  /** spec phases.<id>.stop. */
  stops: {
    context: 'campfire',
    review: 'signposts',
    gather: 'monoliths',
    cluster: 'stacking ground',
    vote: 'ridge',
    actions: 'summit',
    done: 'summit',
  } satisfies Record<Phase, string>,
  /** Not in the spec: a second console of the same room in the same browser, waiting for the first to close. */
  blocked: {
    heading: 'A console is already open',
    body: 'This room already has a console open in another tab or window of this browser. Use that one, or close it and this one takes over.',
  },
  /** Not in the spec: the console with no island tab hosting it. */
  waiting: {
    heading: 'Waiting for the island',
    body: 'Keep this room open on the island as the facilitator, in another tab or window of this browser. The console runs through it.',
  },
} as const;

export function fill(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const v = values[key];
    if (v === undefined) throw new Error(`command bar copy has no value for {${key}}`);
    return String(v);
  });
}
