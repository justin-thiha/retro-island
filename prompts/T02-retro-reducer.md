/poteto-mode Build ticket T02 (Retro reducer with phase rules and tests) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: yes. This reducer is the contract the browser and the room server both run.
Branch: `t02-retro-reducer` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T02, `docs/open-decisions.md` D3, D4, D5, D10, D12. For behaviour, `reference/src/main.js` (constants `PHASES`, `TYPES`, `MOODS`, and functions `addCard`, `vote`, `setPhase`, `plant`). Ignore its `showNames` flag: D5 removed name reveal.

Context. Every later ticket builds UI against this module. It covers every phase now, so features add UI, not rules. Time, ID generation and randomness are inputs, never read inside, so the server and tests are deterministic.

Anonymity is stricter than "hide the author field" (see the D5 amendment in `docs/open-decisions.md`). A card must not be linkable to its author through IDs, ordering or timing. So other players never see an unrevealed card as an object at all, only as a count per column. Reveal works in batches: each batch gives the revealed cards fresh IDs and a shuffled order, so nothing a viewer saw before reveal connects to the text after it.

Data shape. A starting sketch for architect to attack, not a spec:

```ts
type PlayerId = string & { readonly __brand: "PlayerId" };   // same for CardId, ThemeId, ActionId
type Phase = "context" | "review" | "gather" | "cluster" | "vote" | "actions";
type Column = "well" | "improve" | "ask";

interface RetroState {
  phase: Phase;
  startedAt: number | null;                     // set when the facilitator first leaves `context`; drives the sky in T19
  timer: { durationMs: number; endsAt: number | null; pausedRemainingMs: number | null };
  facilitator: PlayerId | null;
  players: Record<PlayerId, { name: string; colour: string; present: boolean }>;
  purpose: string; icebreaker: string;
  moods: Record<PlayerId, 0 | 1 | 2 | 3 | 4>;
  moodsClosed: boolean;                         // facilitator closes the check, or leaving `context` closes it
  previous: Record<ActionId, { text: string; owner: string; due: string; status: "open" | "done" | "carried" | "rescoped" }>;
  cards: Record<CardId, { column: Column; text: string; author: PlayerId; batch: number | null; theme: ThemeId | null }>;  // batch null = pending
  revealBatches: number;
  themes: Record<ThemeId, { name: string }>;
  votes: Record<PlayerId, ThemeId[]>;            // at most 3, duplicates allowed
  votingClosed: boolean;
  topics: { order: ThemeId[]; current: ThemeId | null; endsAt: number | null };
  actions: Record<ActionId, { outcome: string; owner: PlayerId | null; ownerHint: string; due: string; link: string; stage: "draft" | "planted"; progress: "not started" | "in progress"; from: ActionId | null }>;
  nextFacilitator: PlayerId | null;
}

type RetroEvent = { type: "card/add"; column: Column; text: string } | { type: "phase/advance" } | ...;   // one variant per action
interface Ctx { now: number; ids: () => string; random: () => number }
function reduce(state: RetroState, event: RetroEvent, actor: PlayerId, ctx: Ctx): Result<RetroState, Rejection>;
function project(state: RetroState, viewer: PlayerId): PlayerView;

interface PlayerView {
  you: { id: PlayerId; isFacilitator: boolean; pebblesLeft: number };
  phase: Phase; startedAt: number | null; timer: RetroState["timer"];
  players: Array<{ id: PlayerId; name: string; colour: string; present: boolean }>;
  purpose: string; icebreaker: string;
  mood: { logged: number; histogram: [number, number, number, number, number] | null; mine: number | null };
  pending: Record<Column, number>;               // other players' unrevealed cards, counts only
  myCards: Array<{ id: CardId; column: Column; text: string; revealed: boolean }>;
  cards: Array<{ id: CardId; column: Column; text: string; theme: ThemeId | null }>;  // revealed, shuffled per batch
  themes: ...; myVotes: ThemeId[]; tallies: Record<ThemeId, number> | null;
  topics: RetroState["topics"]; previous: ...; actions: ...; nextFacilitator: PlayerId | null;
}
```

Rules to encode, as a table or registry keyed by event type (per the model-the-domain principle), not branches spread through the reducer:

- Which phases accept each event, with card add, edit and delete open in `gather` and `cluster` (D10).
- Facilitator-only events: phase advance and back, timer set, extend and pause, reveal, close voting, topic start, extend and end, handover, remove player, set purpose, icebreaker and previous actions, room close.
- Reveal reveals every pending card as one batch with fresh IDs in shuffled order, and is irreversible. A batch needs at least three cards from at least two authors unless the facilitator sends it with `force: true`. Cards added after a reveal stay pending until the next batch. Stepping back a phase loses no data.
- Clarify pings name a revealed card ID; the server resolves the author internally.
- Three pebbles per player, takeback allowed until close. One mood per player, changeable.
- Drafts (carried from previous actions) may lack an owner or date. Planting needs a non-empty outcome, exactly one owner who is a present player, and a due date.
- Only an author may edit, delete or receive a clarify ping for their card.

`project` is the security boundary. Other players' pending cards appear only in `pending` counts. Revealed cards carry no field that holds or derives from a player ID. A viewer's own cards appear in `myCards`. Tallies appear only after `votingClosed`; before that a viewer sees only their own votes. Before `moodsClosed` the view holds only the count of moods logged; after it, a histogram, and only if at least three were logged. A running aggregate would leak each new mood by subtraction.

Files. `src/retro/types.ts`, `src/retro/rules.ts`, `src/retro/reduce.ts`, `src/retro/project.ts`, `src/retro/initial.ts`, plus tests beside them.

Tests. Behaviour, not implementation. Every rule above gets a case that would fail if the rule broke, including absence assertions on `project` output: serialise the view and assert another player's pending card text is not a substring of it, that no card entry contains any player ID, that card IDs after a batch share nothing with IDs the author's own view showed before it, and that moods before close are a bare count.

Out of scope. Networking, UI, persistence.

Verify. `npm test` and `npm run typecheck` pass. Record the test count in the log.
