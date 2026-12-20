/poteto-mode Build ticket T62 (Run sheet model) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. A pure module over the existing `PlayerView`; nothing crosses the wire.
Branch: `t62-run-sheet` off `main`.
Read first: `CLAUDE.md`, `tickets.md` sections T62 and T64, `docs/open-decisions.md` D5, D10 and D16, `docs/audits/release-2-qa.md` findings 3 to 5, and `art/facilitator/lab.html` lines 182 to 242, the lab's own run sheet (`SHEET`), which this module turns into tested code.

Context. D16 replaces the dock with layouts that all render one model of the facilitator's next step. This ticket is that model and nothing visible. The command bar (T64), the console (T78) and the facilitator guide (T75) read it, so they never disagree about readiness. It can start now; its PR merges after gate R1 holds.

Data shape. A sketch to build against; settle names in the todolist before writing logic.

```ts
// src/retro/runsheet.ts
export interface Check {
  readonly id: string;          // stable, for tests and data attributes
  readonly label: string;       // "5 of 8 have logged a mood"
  readonly done: number;        // room totals only
  readonly of: number | null;   // null when there is no total to reach
  readonly ok: boolean;
}
export interface Primary {
  readonly type: PlayerEventType;   // must pass can(view, type)
  readonly event: PlayerEvent | null; // complete when the view holds every field; null when the layout adds a local one
  readonly label: string;
  readonly irreversible: string | null; // the line under the button
}
export interface RunSheet {
  readonly phase: Phase;
  readonly say: string;
  readonly checks: readonly Check[];
  readonly primary: Primary | null;
  readonly ready: boolean;
  readonly notReady: string | null; // names what is not done, for the confirm
  readonly next: Phase | null;      // nextPhase(view.phase)
}
export function runSheet(view: PlayerView): RunSheet;
```

Where each fact comes from, all in `PlayerView` (`src/retro/project.ts` lines 69 to 111): moods logged from `mood.logged` (open) and the present players in `players`; signposts decided from `previous[].status`; pending cards from `pending` plus the viewer's own drafts in `myCards`, and reveals from `batches`; loose cards from `cards[].theme === null`; pebbles spent from `votes.spent`; the agenda and the running topic from `votes.agenda`, `topic` and `discussed`; finish blockers from `finishBlockers` (`src/retro/rules.ts` line 223), which takes `{ actions }`; the next facilitator from `nextFacilitator`. `nextPhase` is `src/retro/rules.ts` lines 157 to 160 and `can` is lines 887 to 899.

Primaries that need local input. `retro/finish` needs the export header the facilitator types, so its `event` is null and the layout adds `header`. `topic/start` names the next agenda topic, which the view holds, so its `event` is complete.

Files. `src/retro/runsheet.ts` and `src/retro/runsheet.test.ts`, using the fixtures in `src/retro/testkit.ts` (`goTo`, `add`, `clustered`, `play`). `src/retro/boundary.test.ts` scans the folder for React and three imports, so the new module is covered by being there.

Out of scope. Any component, the dock, and the setup screen (T63). Lab actions that are not reducer events stay out of `primary`: "Gather everyone at the signposts" is the `gather` wire message and "Download notes" is local to the facilitator's browser. A layout offers those as room tools.

Verify.

    npm test
    npm run typecheck

The table-driven tests cover each phase in progress and ready, vote before and after close, a running topic, and actions with blocking drafts. One test walks every row and asserts `can(view, primary.type).ok`. One test serialises every `RunSheet` the table produces and asserts no player ID and no player name appears in `checks` (D5: counts are room totals, never per person). No verify feature runs, since nothing visible changes.

Traps.

- A reveal needs 3 cards from 2 authors, as the lab says (`LIMITS.revealMinCards` and `revealMinAuthors`, `src/retro/rules.ts` lines 45 and 46). Build every number in copy from `LIMITS`.
- Other players' pending counts are stepped (D5 amendment): they refresh at each reveal and every 30 seconds. A "cards written" check can lag by up to 30 seconds. Say so in the check's label or its sub-line rather than presenting it as live.
- "Notes downloaded" is in the lab's done row but not in `PlayerView`. Do not add it to the view; the done phase's checks hold only what the view holds.
- `phase/advance` from `context` also closes the mood check (`src/retro/rules.ts` line 454). The context row's `notReady` must say that moving on closes it.
- The lab's `say` lines are the starting copy. T61 records the final copy in `art/facilitator/spec.json`; if T61 lands first, take the copy from there.
