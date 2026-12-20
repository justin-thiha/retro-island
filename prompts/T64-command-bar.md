/poteto-mode Build ticket T64 (Facilitator command bar on the run sheet) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. The bar renders T62's pure model and sends the events the dock sends today.
Branch: `t64-command-bar` off `main`.
Read first: `CLAUDE.md` (the design hand-off rule), `tickets.md` sections T64, T61, T62, T63, T65 and T66 and the Release 2 gates table, `docs/open-decisions.md` D5, D10 and D16, `docs/audits/release-2-qa.md` in full, T61's hand-off (`art/facilitator/spec.json`, `art/facilitator/README.md`, `art/facilitator/reference/`), T62's `src/retro/runsheet.ts`, and the dock it replaces: `src/dock/Dock.tsx`, `src/dock/sections.tsx` (697 lines) and `src/board/Board.tsx`.

Context. Gate R2 holds until T61 is merged; do not start before. D16: a first-time facilitator can tell, in every phase, what to say, whether the room is ready and the one thing to press. The bar is the hand-off's layout B; build to `art/facilitator/spec.json` and its reference renders, and never restyle in code.

Data shape. The bar is a view of `runSheet(view)` (T62) plus the copy in `spec.json`. Its only state is local UI state: whether More is open and which confirm is showing.

```ts
// src/facilitator/CommandBar.tsx reads
const sheet = runSheet(view);                 // phase, say, checks, primary, ready, notReady, next
type Confirm = { readonly kind: 'advance' | 'back' | 'finish' | 'replace-signposts'; readonly names: string } | null;
```

Where each dock control goes. Every event the dock sends today must stay reachable; list them in the todolist and tick each off.

- The strip: phase name, the one timer, the room-total pulse, `sheet.primary`, Next (or Finish in Agree actions), More. The HUD timer (`src/board/Timer.tsx`) and the dock's `TimerControls` (`sections.tsx` line 51) both show a clock today; the facilitator sees one.
- More: the line to say, the checks, and the room tools from `spec.json`: people (handover and remove, `PlayerControls`, line 137), timer length (`TimerControls`), gather (`GatherControl`, line 125), reveal authors (`AuthorsControls`, line 257), close room (`RoomControls`, line 189), extras (`GrabbingControl`, line 99, until T67), the setup screen (T63), and the phase's own tools: reveal with Reveal anyway (`RevealControls`, line 225), signposts paste (`PreviousControls`, line 361), vote and topics (`VoteControls`, line 609, `TopicControls`, line 585), wrap-up export and copy (`WrapUpControls`, line 462), and notes download and copy (`NotesControls`, line 548).
- The ready toast offers the next phase once `sheet.ready`.
- Confirms: moving on before ready names `sheet.notReady`; Finish; going back a phase while a topic runs or time has passed; replacing signposts. Each irreversible action shows its `spec.json` line under its button.

Mount once. `Board.tsx` mounts `<Dock>` in two places (line 95 while the board is closed, line 133 inside it while open), so everything typed is lost when the board opens or closes (QA finding 1). Mount the bar once. The board's focus trap (`cycle`, lines 16 to 28) must still reach it while the board is open; extend the trap to the bar's container rather than moving the bar between trees.

Phase names lead. The dock's section titles use island names (`Campfire`, `Signposts`, `Wrap-up`, lines 674 to 679). Lead with `PHASE_INFO` labels (`src/board/phases.ts`), and let `STOP_LABEL` (`src/world/ground/stops.ts` line 25) follow.

Files. A new `src/facilitator/` folder (bar, More drawer, toast, confirm, its CSS); `src/board/Board.tsx`; `src/board/Hud.tsx` and `Timer.tsx` for the single timer; delete `src/dock/` (`Dock.tsx`, `sections.tsx`, `dock.css`) and move any pure helper that survives (`useCopy`, `notesFile`, `download`) next to its new caller.

Out of scope. The console (T78), link recovery (T65), the QA fixes T66 owns (timer overtime, name tags, reveal count staleness), the extras set (T67).

Verify.

- `npm test`, `npm run typecheck`.
- The verify features that drive `[data-dock-*]` must drive the bar instead. Today 102 selectors across `facilitatorDock`, `finishRetro`, `flags`, `signposts`, `revealAuthors`, `voting`, `campfire`, `reflections`, `cluster`, `grab`, `cardPreview`, `worldState`, `throwPlayers`, `lifecycle`, `boardShell`, `hoverPreview` and `sharedRetro` use them, through `dockClick` and `waitDock` (`.claude/skills/verify/scripts/verify.mjs` lines 844 to 850). Give the bar stable hooks (for example `[data-command-bar]`, `[data-command="<id>"]`, `[data-more]`, `[data-confirm]`, `[data-run-check="<id>"]`), change the helpers first, then each feature, and rename `facilitator-dock` to a `command-bar` feature with its doc. Update `.claude/skills/verify/SKILL.md`'s dock paragraphs.

      node .claude/skills/verify/scripts/verify.mjs all
      node .claude/skills/verify/scripts/verify.mjs all --gpu

  Compare each feature with T74's baseline. The new feature checks the QA repros by name: typed text survives opening and closing the board, Advance from Gather with cards face down asks once and names them, Finish asks once, Back during a topic asks once, Agree actions shows Finish, and one timer is on screen. Screenshots at 1280 by 720, and inside the board at 390 by 844.

Traps.

- Do not compute readiness in a component. If the bar needs a fact the run sheet lacks, add it to `src/retro/runsheet.ts` with a test (D16).
- The command bar is rendered only for the facilitator. Like the dock (`Dock.tsx` lines 19 to 22), it renders nothing, not even hidden markup, for anyone else.
- Counts are room totals (D5). A check never names who has or has not written or logged.
- Leave hooks T78 can reuse: the console renders the same run sheet, and the bar collapses to a pill while it is open.
