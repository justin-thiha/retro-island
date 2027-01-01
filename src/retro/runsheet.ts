// The facilitator's run sheet (D16): per phase, the line to say, the room-total
// checks, the one primary action and whether the room is ready to move on. Every
// facilitator layout and the facilitator guide read this one pure function, so they
// never disagree. Counts are room totals only, never per person (D5).

import { openSlots, type Agenda } from './agenda';
import { totalCount } from './formats';
import { nudgeOf } from './nudge';
import type { PlayerView } from './project';
import { isPlantedTodo, LIMITS, nextPhase } from './rules';
import type { EventOf, Phase, PlayerEventType, PlayerId, ThemeId, Timer } from './types';

export interface Check {
  /** Stable, for tests and data attributes. */
  readonly id: string;
  readonly label: string;
  readonly sub: string | null;
  /** Room totals only. A yes-or-no check counts 0 or 1 of 1. */
  readonly done: number;
  /** Null when there is no total to reach. */
  readonly of: number | null;
  readonly ok: boolean;
  /** When a stepped count was last refreshed; null for a count that is always current. */
  readonly countedAt: number | null;
}

interface PrimaryOf<K extends PlayerEventType> {
  readonly type: K;
  /** Complete when the view holds every field; null when the layout adds a local one. */
  readonly event: EventOf<K> | null;
  readonly label: string;
  /** The line under the button: for an action that cannot be undone, and for Finish, which can be reopened. */
  readonly irreversible: string | null;
  /** An optional step: Next stays offered beside it. */
  readonly soft: boolean;
}
/** The one sun button. Its type always passes can(view, type). */
export type Primary = { [K in PlayerEventType]: PrimaryOf<K> }[PlayerEventType];

/**
 * The one timer the facilitator sees (spec rules.oneTimer). While a topic runs it is the
 * topic's timebox and +1 sends topic/extend; otherwise it is the phase timer (rules.topicTimer).
 * The layout picks the extension's ms. `leftMs` is negative once the time is up.
 */
export type Clock =
  | { readonly of: 'topic'; readonly leftMs: number; readonly durationMs: number; readonly extend: 'topic/extend' }
  | {
      readonly of: 'phase';
      readonly leftMs: number;
      readonly durationMs: number;
      readonly state: Timer['kind'];
      readonly extend: 'timer/extend';
    };

/** One raised hand in the queue. Named on purpose: a queue is per person by design, so it never sits beside a card or a count. */
export interface Hand {
  readonly player: PlayerId;
  readonly name: string;
  readonly colour: string;
}

/** A tied theme the facilitator may start when the agenda leaves the pick to them. */
export interface ThemeChoice {
  readonly theme: ThemeId;
  readonly name: string;
}

interface Base {
  readonly phase: Phase;
  /** The room total the strip shows beside the timer. Null when the view holds no total to show (a mood check closed under the histogram minimum). */
  readonly pulse: string | null;
  /** Null in done, where no timer runs. */
  readonly clock: Clock | null;
  readonly say: string;
  readonly checks: readonly Check[];
  /** The note at the fourth action or experiment (T93), which the facilitator can dismiss. Not a check: it never holds the room up. */
  readonly nudge: string | null;
  readonly primary: Primary | null;
  /** The finished primary's label (Mood check closed, Cards revealed: 19), shown done in its slot. Null while a primary is offered or when the phase has none to finish. */
  readonly primaryDone: string | null;
  /** The tied themes to choose from while the primary is a pick (its event is null). Empty otherwise. */
  readonly pick: readonly ThemeChoice[];
  /** Cards written but not yet revealed (a room total, stepped every 30 seconds for other players' cards, D5). Cluster offers their reveal in the drawer. */
  readonly waiting: number;
  /** When `waiting` was last refreshed. Null in a phase that takes no cards, and before the first refresh. */
  readonly countedAt: number | null;
  /** What sits in the Next slot in actions: retro/finish in every actions state. Null in every other phase. */
  readonly finish: Primary | null;
  /** nextPhase(view.phase): null in actions, where Finish sits instead, and in done. */
  readonly next: Phase | null;
  /** The hands-up queue, oldest first, while a topic runs (spec rules.handsOnlyInTopic); empty otherwise. */
  readonly hands: readonly Hand[];
}
export type RunSheet = Base & Readiness;

/** `notReady` names what is not done, for the confirm before moving on early. */
export type Readiness =
  | { readonly ready: true; readonly readyLine: string | null }
  | { readonly ready: false; readonly notReady: string };

/**
 * The copy, transcribed from T61's art/facilitator/spec.json. `{name}` is filled from
 * the view or from LIMITS. runsheet.test.ts holds this against the spec when it is present.
 */
export const COPY = {
  irreversible: {
    'moods/close': 'Cannot be undone. The fire shows the spread once {moodHistogramMin} or more have logged.',
    'cards/reveal': 'Cannot be undone. Cards turn face up, shuffled and unattributed.',
    'voting/close': 'Cannot be undone. Tallies become visible to everyone.',
    'retro/finish': 'The board turns read-only and the notes print at the summit. You can reopen it until the room closes.',
  },
  phases: {
    context: {
      say: 'Read the purpose out, ask the icebreaker, then ask everyone to toss a log on the fire for how the last stretch felt.',
      checks: {
        purpose: { label: 'Purpose is on the board' },
        moods: {
          label: '{logged} of {everyone} logged a mood',
          closedLabel: 'Mood check closed',
          sub: 'The fire shows the spread once {moodHistogramMin} or more have logged; nobody is singled out.',
        },
      },
      primary: { label: 'Close mood check', doneLabel: 'Mood check closed' },
      pulse: '{logged}/{everyone} moods',
      /** Not in the spec: the optional health check (T83), which closes after the moods. */
      health: {
        check: {
          label: '{answered} of {everyone} answered the health check',
          closedLabel: 'Health check closed',
          sub: 'A total shows only for statements {moodHistogramMin} or more people scored.',
        },
        primary: {
          label: 'Close health check',
          doneLabel: 'Checks closed',
          irreversible: 'Cannot be undone. Everyone sees the totals for each statement {moodHistogramMin} or more scored.',
        },
        pulse: '{answered}/{everyone} health',
        readyLine: 'The mood and health checks are done.',
        notReady: 'Not everyone has answered the health check ({count} to go). Moving on closes it.',
      },
      readyLine: 'Everyone has logged a mood.',
      /** Closed before everyone logged, or with too few moods for the room to show how many. */
      closedReadyLine: 'Mood check closed.',
      notReady: 'Not everyone has logged a mood ({count} to go). Moving on closes the mood check.',
    },
    review: {
      say: 'Walk the signposts together. For each one ask: done, carry it forward, or re-scope?',
      empty: 'Nothing to review: no actions were pasted at setup.',
      checks: {
        signposts: { label: 'Signposts up: {signposts}', sub: 'From the list you pasted during setup.' },
        decided: { label: '{decided} of {signposts} decided' },
      },
      primary: {},
      pulse: '{decided}/{signposts} decided',
      readyLine: 'Every signpost is decided.',
      notReady: 'Signposts still open: {undecided}.',
    },
    gather: {
      say: '{gatherTime} of quiet writing. One idea per card. Nobody sees text until I reveal.',
      checks: {
        written: {
          label: 'Cards written: {written}',
          afterRevealLabel: 'Face down: {written}',
          sub: 'Updates every {pendingStepSeconds} seconds. A reveal needs {revealMinCards} cards from {revealMinAuthors} people so no card points at its writer.',
        },
        revealed: { label: 'Cards revealed' },
      },
      primary: { label: 'Reveal cards', doneLabel: 'Cards revealed: {revealed}' },
      pulse: { faceDown: 'Face down: {written}', revealed: 'Revealed: {revealed}' },
      readyLine: 'Cards are revealed.',
      notReady: 'Cards are still face down.',
    },
    cluster: {
      say: 'Drag cards together on the board. If a card is unclear, use Clarify: the writer gets a private nudge.',
      checks: {
        themed: { label: 'In a theme: {themed} of {revealed} cards', sub: 'Loose cards cannot get pebbles.' },
        themes: { label: 'Themes named: {themes}' },
      },
      primary: {},
      pulse: '{loose} loose',
      readyLine: 'Every card is in a theme.',
      notReady: 'Cards not in a theme: {loose}.',
    },
    vote: {
      say: 'Spend your {pebbles} pebbles. Tallies stay hidden until I close voting. Then we take the top themes one at a time.',
      checks: {
        // The view counts people who spent every pebble, not pebbles (project.ts votesView).
        spent: { label: '{spent} of {voters} have spent all {pebbles} pebbles' },
        closed: { label: 'Voting closed' },
        // Time left is the sheet's clock, so the topic line does not show a second timer.
        topic: { label: 'Now discussing: {topic}', sub: 'More on the agenda: {agendaLeft}.' },
        discussed: { label: 'Topics discussed: {discussed} of {agendaLength}' },
      },
      primary: {
        open: { label: 'Close voting' },
        closedIdle: { label: 'Start topic: {nextTopic}' },
        closedPick: { label: 'Pick a tied topic' },
        topicRunning: { label: 'End this topic' },
      },
      pulse: { open: '{spent}/{voters} voted', topicRunning: 'Topic on now', closedIdle: '{discussed}/{agendaLength} topics' },
      readyLine: 'Every topic is discussed.',
      notReady: {
        open: 'Not everyone has spent their pebbles ({unvoted} to go).',
        allSpent: 'Voting is still open.',
        closed: 'Topics still to discuss: {undiscussed}.',
      },
    },
    actions: {
      say: 'What will we do differently? A flag needs only its outcome. Owner and due are optional.',
      checks: {
        planted: { label: 'Flags planted: {planted}' },
        drafts: {
          label: 'No drafts left',
          remainingLabel: 'Drafts still on the board: {drafts}',
          sub: 'Finishing plants each draft that has text and drops the empty ones.',
        },
        next: { label: 'Next facilitator chosen' },
      },
      primary: { noNext: { label: 'Spin for next facilitator' }, ready: { label: 'Finish retro' } },
      pulse: '{planted} flags',
      readyLine: 'Everything agreed is planted.',
      notReady: 'Drafts still on the board: {drafts}.',
    },
    done: {
      say: 'Thank everyone. Download the notes before you close the room: nothing else is kept.',
      checks: {},
      primary: {},
      pulse: 'notes ready',
    },
  },
} as const;

const RULE_NUMBERS = {
  revealMinCards: LIMITS.revealMinCards,
  revealMinAuthors: LIMITS.revealMinAuthors,
  moodHistogramMin: LIMITS.moodHistogramMin,
  pendingStepSeconds: LIMITS.pendingStepMs / 1000,
};

/** Fills `{name}` from the view's values and LIMITS. A missing value is a bug in this file. The room's vote rules come from the view, never LIMITS. */
function fill(template: string, values: Readonly<Record<string, string | number>> = {}): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const v = values[key] ?? RULE_NUMBERS[key as keyof typeof RULE_NUMBERS];
    if (v === undefined) throw new Error(`run sheet copy has no value for {${key}}`);
    return String(v);
  });
}

/** Room totals read off the view, named as the copy names them. */
interface Facts {
  readonly view: PlayerView;
  /** Players not removed, the ones who stepped away included: a mood or a vote stays counted after its player leaves. */
  readonly everyone: number;
  readonly written: number;
  readonly loose: number;
  readonly drafts: number;
}

function facts(view: PlayerView): Facts {
  return {
    view,
    everyone: view.players.length,
    written: totalCount(view.pending) + view.myCards.filter((c) => c.ref.kind === 'draft').length,
    loose: view.cards.filter((c) => c.theme === null).length,
    drafts: view.actions.filter((a) => a.stage === 'draft').length,
  };
}

function check(id: string, label: string, done: number, of: number | null, ok: boolean, sub: string | null = null, countedAt: number | null = null): Check {
  return { id, label, sub, done, of, ok, countedAt };
}
const yesNo = (id: string, label: string, ok: boolean): Check => check(id, label, ok ? 1 : 0, 1, ok);

function primary<K extends PlayerEventType>(
  type: K,
  event: EventOf<K> | null,
  label: string,
  more: { readonly soft?: boolean; readonly irreversible?: string } = {},
): PrimaryOf<K> {
  const line: string | undefined = more.irreversible ?? (COPY.irreversible as Partial<Record<PlayerEventType, string>>)[type];
  return {
    type,
    event,
    label,
    irreversible: line === undefined ? null : fill(line),
    soft: more.soft ?? false,
  };
}

const readiness = (ready: boolean, readyLine: string | null, notReady: string): Readiness =>
  ready ? { ready: true, readyLine } : { ready: false, notReady };

type Row = Omit<Base, 'phase' | 'nudge' | 'next' | 'finish' | 'clock' | 'primaryDone' | 'pick' | 'waiting' | 'countedAt' | 'hands'> &
  Readiness & { readonly finish?: Primary; readonly primaryDone?: string; readonly pick?: readonly ThemeChoice[] };

/** One row per phase: adding a phase without a run sheet fails to compile. */
const SHEETS: { readonly [P in Phase]: (f: Facts) => Row } = {
  context: ({ view, everyone }) => {
    const c = COPY.phases.context;
    const moods =
      view.mood.kind === 'open'
        ? check('moods', fill(c.checks.moods.label, { logged: view.mood.logged, everyone }), view.mood.logged, everyone, view.mood.logged >= everyone, fill(c.checks.moods.sub))
        : yesNo('moods', c.checks.moods.closedLabel, true);
    const missing = view.mood.kind === 'open' ? Math.max(0, everyone - view.mood.logged) : 0;
    // Once closed, the count is the histogram's, which the room withholds under its minimum.
    const logged = view.mood.kind === 'open' ? view.mood.logged : view.mood.histogram?.reduce((a, b) => a + b, 0);
    const row: Row = {
      say: c.say,
      pulse: logged === undefined ? null : fill(c.pulse, { logged, everyone }),
      checks: [yesNo('purpose', c.checks.purpose.label, view.purpose.trim() !== ''), moods],
      primary: view.mood.kind === 'open' ? primary('moods/close', { type: 'moods/close' }, c.primary.label) : null,
      ...(view.mood.kind === 'closed' && { primaryDone: c.primary.doneLabel }),
      ...readiness(moods.ok, logged !== undefined && logged >= everyone ? c.readyLine : c.closedReadyLine, fill(c.notReady, { count: missing })),
    };
    if (view.health.kind === 'off') return row;
    const h = c.health;
    const open = view.health.kind === 'open' ? view.health : null;
    const health =
      open === null
        ? yesNo('health', h.check.closedLabel, true)
        : check('health', fill(h.check.label, { answered: open.answered, everyone }), open.answered, everyone, open.answered >= everyone, fill(h.check.sub));
    const closing = open !== null && row.primary === null;
    return {
      ...row,
      checks: [...row.checks, health],
      ...(closing && { pulse: fill(h.pulse, { answered: open.answered, everyone }), primary: primary('health/close', { type: 'health/close' }, h.primary.label, { irreversible: h.primary.irreversible }) }),
      primaryDone: h.primary.doneLabel,
      ...readiness(
        moods.ok && health.ok,
        h.readyLine,
        [...(moods.ok ? [] : [fill(c.notReady, { count: missing })]), ...(open === null || health.ok ? [] : [fill(h.notReady, { count: everyone - open.answered })])].join(' '),
      ),
    };
  },

  review: ({ view }) => {
    const c = COPY.phases.review;
    const signposts = view.previous.length;
    const decided = view.previous.filter((p) => p.status.kind !== 'open').length;
    const checks =
      signposts === 0
        ? [check('signposts', c.empty, 0, null, true)]
        : [
            check('signposts', fill(c.checks.signposts.label, { signposts }), signposts, null, true, c.checks.signposts.sub),
            check('decided', fill(c.checks.decided.label, { decided, signposts }), decided, signposts, decided === signposts),
          ];
    return {
      say: c.say,
      // With nothing pasted there is nothing to count; the check says so.
      pulse: signposts === 0 ? null : fill(c.pulse, { decided, signposts }),
      checks,
      primary: null,
      ...readiness(decided === signposts, c.readyLine, fill(c.notReady, { undecided: signposts - decided })),
    };
  },

  gather: ({ view, written }) => {
    const c = COPY.phases.gather;
    const revealed = view.batches > 0 && written === 0;
    const shown = view.cards.length;
    const { gather } = view.plan.minutes;
    return {
      say: fill(c.say, { gatherTime: gather === 1 ? '1 minute' : `${gather} minutes` }),
      // Face down while anything waits or nothing is revealed yet, so the count that needs a reveal leads.
      pulse: view.batches === 0 || written > 0 ? fill(c.pulse.faceDown, { written }) : fill(c.pulse.revealed, { revealed: shown }),
      checks: [
        view.batches === 0
          ? check('written', fill(c.checks.written.label, { written }), written, null, written >= LIMITS.revealMinCards, fill(c.checks.written.sub), view.pendingAt)
          : check('written', fill(c.checks.written.afterRevealLabel, { written }), written, null, written === 0, fill(c.checks.written.sub), view.pendingAt),
        yesNo('revealed', c.checks.revealed.label, revealed),
      ],
      // Never a count in the label: other players' counts step every 30 seconds (D5).
      primary: revealed ? null : primary('cards/reveal', { type: 'cards/reveal', force: false }, c.primary.label),
      ...(revealed && { primaryDone: fill(c.primary.doneLabel, { revealed: shown }) }),
      ...readiness(revealed, c.readyLine, c.notReady),
    };
  },

  cluster: ({ view, loose, written }) => {
    const c = COPY.phases.cluster;
    const revealed = view.cards.length;
    const themed = revealed - loose;
    const themes = view.themes.length;
    return {
      say: c.say,
      pulse: fill(c.pulse, { loose }),
      checks: [
        check('themed', fill(c.checks.themed.label, { themed, revealed }), themed, revealed, loose === 0, c.checks.themed.sub),
        check('themes', fill(c.checks.themes.label, { themes }), themes, null, themes > 0 || revealed === 0),
      ],
      primary: null,
      // A card still face down is not in a theme either: it must be revealed before the vote, which takes no reveal.
      ...readiness(loose === 0 && written === 0, c.readyLine, fill(c.notReady, { loose: loose + written })),
    };
  },

  vote: ({ view, everyone: voters }) => {
    const c = COPY.phases.vote;
    const { pebbles } = view.rules;
    const say = fill(c.say, { pebbles });
    if (view.votes.kind === 'open') {
      const spent = view.votes.spent;
      return {
        say,
        pulse: fill(c.pulse.open, { spent, voters }),
        checks: [check('spent', fill(c.checks.spent.label, { spent, voters, pebbles }), spent, voters, spent >= voters)],
        primary: primary('voting/close', { type: 'voting/close' }, c.primary.open.label),
        ...readiness(false, c.readyLine, spent >= voters ? c.notReady.allSpent : fill(c.notReady.open, { unvoted: voters - spent })),
      };
    }
    // A discussed topic may run again; while it runs it counts as running, not as discussed too.
    const running = view.topic?.theme;
    const discussed = view.discussed.filter((t) => t !== running);
    const started = running === undefined ? discussed : [...discussed, running];
    const left = remaining(view.votes.agenda, started);
    const progress = { discussed: discussed.length, agendaLength: started.length + left.length, agendaLeft: left.length };
    const name = (id: ThemeId) => view.themes.find((t) => t.id === id)?.name ?? '';
    const nextTopic = nextOnAgenda(view.votes.agenda, started);
    const closed = yesNo('closed', c.checks.closed.label, true);
    if (view.topic !== null) {
      return {
        say,
        pulse: c.pulse.topicRunning,
        checks: [
          closed,
          check('topic', fill(c.checks.topic.label, { topic: name(view.topic.theme) }), progress.discussed, progress.agendaLength, false, fill(c.checks.topic.sub, progress)),
        ],
        primary: primary('topic/end', { type: 'topic/end' }, c.primary.topicRunning.label),
        ...readiness(false, c.readyLine, fill(c.notReady.closed, { undiscussed: left.length + 1 })),
      };
    }
    return {
      say,
      pulse: fill(c.pulse.closedIdle, progress),
      ...(nextTopic === 'pick' && { pick: tiedLeft(view.votes.agenda, started).map((theme) => ({ theme, name: name(theme) })) }),
      checks: [closed, check('discussed', fill(c.checks.discussed.label, progress), progress.discussed, progress.agendaLength, nextTopic === null)],
      primary:
        nextTopic === null
          ? null
          : nextTopic === 'pick'
            ? // Tied themes share the open slots: the facilitator chooses, and the layout adds the theme.
              primary('topic/start', null, c.primary.closedPick.label)
            : primary('topic/start', { type: 'topic/start', theme: nextTopic }, fill(c.primary.closedIdle.label, { nextTopic: name(nextTopic) })),
      ...readiness(nextTopic === null, c.readyLine, fill(c.notReady.closed, { undiscussed: left.length })),
    };
  },

  actions: ({ view, drafts }) => {
    const c = COPY.phases.actions;
    const planted = view.actions.filter(isPlantedTodo).length;
    // Insights included: a retro that agreed only insights is not unfinished (D21).
    const agreed = view.actions.length - drafts;
    const chosen = view.nextFacilitator !== null;
    const canSpin = view.players.some((p) => p.present && p.id !== view.facilitator);
    return {
      say: c.say,
      pulse: fill(c.pulse, { planted }),
      checks: [
        check('planted', fill(c.checks.planted.label, { planted }), planted, null, agreed > 0),
        check(
          'drafts',
          drafts === 0 ? c.checks.drafts.label : fill(c.checks.drafts.remainingLabel, { drafts }),
          agreed,
          agreed + drafts,
          drafts === 0,
          c.checks.drafts.sub,
        ),
        yesNo('next', c.checks.next.label, chosen),
      ],
      primary: !chosen && canSpin ? primary('next/spin', { type: 'next/spin' }, c.primary.noNext.label, { soft: true }) : null,
      // The layout adds the export header the facilitator types.
      finish: primary('retro/finish', null, c.primary.ready.label),
      ...readiness(drafts === 0, c.readyLine, fill(c.notReady, { drafts })),
    };
  },

  done: () => ({
    say: COPY.phases.done.say,
    pulse: COPY.phases.done.pulse,
    checks: [],
    primary: null,
    ...readiness(true, null, ''),
  }),
};

/** The next topic to start: a sure theme, 'pick' when only tied themes share the open slots, or null when none is left. */
function nextOnAgenda(a: Agenda, started: readonly ThemeId[]): ThemeId | 'pick' | null {
  const fresh = (t: ThemeId) => !started.includes(t);
  if (a.kind === 'clear') return a.topics.find(fresh) ?? null;
  const sure = a.sure.find(fresh);
  if (sure !== undefined) return sure;
  return openSlots(a, started) > 0 && a.tied.some(fresh) ? 'pick' : null;
}

/** The tied themes not yet started, the choices of a pick. */
function tiedLeft(a: Agenda, started: readonly ThemeId[]): ThemeId[] {
  return a.kind === 'pick' ? a.tied.filter((t) => !started.includes(t)) : [];
}

/** Agenda themes still to start, in agenda order; a pick agenda counts only its open tie slots. */
function remaining(a: Agenda, started: readonly ThemeId[]): ThemeId[] {
  const fresh = (t: ThemeId) => !started.includes(t);
  if (a.kind === 'clear') return a.topics.filter(fresh);
  return [...a.sure.filter(fresh), ...a.tied.filter(fresh).slice(0, openSlots(a, started))];
}

function hands(view: PlayerView): Hand[] {
  if (view.topic === null) return [];
  return view.hands.flatMap((id) => {
    const p = view.players.find((q) => q.id === id);
    return p === undefined ? [] : [{ player: id, name: p.name, colour: p.colour }];
  });
}

function clock(view: PlayerView, now: number): Clock | null {
  if (view.phase === 'done') return null;
  const t = view.topic;
  if (t !== null) return { of: 'topic', leftMs: t.endsAt - now, durationMs: t.durationMs, extend: 'topic/extend' };
  const timer = view.timer;
  const leftMs = timer.kind === 'running' ? timer.endsAt - now : timer.kind === 'paused' ? timer.remainingMs : timer.durationMs;
  return { of: 'phase', leftMs, durationMs: timer.durationMs, state: timer.kind, extend: 'timer/extend' };
}

/**
 * The facilitator's next step for this view at `now` (ms, the clock the view's endsAt
 * uses). Pure and total. Pass the facilitator's own view: for any other player the
 * primary would not pass can().
 */
export function runSheet(view: PlayerView, now: number): RunSheet {
  const f = facts(view);
  const { finish = null, primaryDone = null, pick = [], ...row } = SHEETS[view.phase](f);
  return { phase: view.phase, next: nextPhase(view.phase), clock: clock(view, now), finish, primaryDone, pick, waiting: f.written, countedAt: view.pendingAt, hands: hands(view), nudge: nudgeOf(view), ...row };
}
