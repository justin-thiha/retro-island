/poteto-mode Build ticket T103 (Summit on the actions and finished boards) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. The shape is below.
Branch: `t103-summit-board` off `main`, after T98, T89, T90 and T93 have merged.
Read first: `CLAUDE.md` (D5, D8, design hand-off rule), `tickets.md` sections T103, T88, T89, T90, T93, T67 and T71, `docs/open-decisions.md` D5, D8, D21 and D22 (with its 20 December 2026 clarification), `art/actions/README.md` and `art/actions/lab.html`, `src/board/scene/` (what T98 settled), `src/board/PhasePanel.tsx`, `src/board/phases/actions/ActionsPanel.tsx`, `actions.css` and `due.ts`, `src/board/phases/done/FinishedPanel.tsx` and `finished.css`, `src/report/Report.tsx`, `src/retro/notes.ts` (`finishedNotes`, `printedNotes`), `src/facilitator/CommandBar.tsx` and `Drawer.tsx` (downloads, Close room, and T89's Reopen), `.claude/skills/verify/features/flags.md` and `finish.md`, and the `flags` and `finish` features in `.claude/skills/verify/scripts/verify.mjs`.

Context. Today the actions screen is a form and two lists, and the finished screen is a note, the styled report and a plain-text fold. This ticket was written before T88, T90 and T93 landed, and the code above is the pre-T88 panel, so read the panel as they leave it: owner and due default, kinds exist, drafts and the nudge are in. The maintainer approved the lab's one summit scene for both phases. Build the lab's look, not its scaffolding.

Data shape. Everything is derived from `view.actions`, `view.phase`, `view.finish`, `view.nextFacilitator` and `view.players`.

```ts
// src/board/phases/summit/layout.ts (new folder), pure and tested
/** Flags per terrace row at `width`, and a stem height that varies by index only, never by owner or text. */
export function terraces(count: number, width: number): readonly { readonly row: number; readonly stem: number }[];
/** What a Finish would leave behind: capture text and the fields of an open edit, to show as "Not planted". */
export function unplanted(capture: string, edit: { readonly outcome: string } | null): string[];
```

- `PANELS.actions` and `PANELS.done` render one scene component. Keep `due.ts`; fold `ActionsPanel` and `FinishedPanel` into the new folder and delete the old files in the same PR, migrating every importer.
- Keep `Flag`'s single-flight and refusal handling. The edit form is a popover on the scene, not a separate list.
- The finish celebration plays when `view.phase` turns `done` while the scene is mounted and the board is open. A first render, a reload and a late join show the lit beacon at once. It runs under two seconds, has no more than two flashes a second, ends on Skip or Escape, and is skipped under reduced motion. Wire the celebrations extra's off switch once T67 and T71 exist; until then only reduced motion stops it. Build it from CSS keyframes, no library.
- Keep `Report` (`data-report`) and the plain-text `<details>` with `printedNotes`. Download, Reopen and Close room stay in the bar and drawer.
- The decorative crew is the same for everyone and follows no data.

Files. `src/board/phases/summit/` (new), `src/board/PhasePanel.tsx`, `src/board/phases/actions/due.ts` if moved, the old `ActionsPanel.tsx` and `FinishedPanel.tsx` removed, `actions.css` and `finished.css` folded in, the verify features and their docs.

Out of scope. The world's flags and fireworks (T93 and T71), T84's wrap-up votes, the command bar's content, and any change to the reducer, projection or wire.

Verify.

- `npm test`, `npm run typecheck`. Unit tests for `terraces` and `unplanted`.
- Extend `flags`: Enter plants for the team and next retro, each kind plants, the nudge shows at four, and a refused plant keeps its form. Extend `finish`: the board shows the report and the plain text in the scene, the celebration can be skipped and does not play after a reload, and text left in the capture box at Finish shows as "Not planted".

      node .claude/skills/verify/scripts/verify.mjs flags
      node .claude/skills/verify/scripts/verify.mjs finish

- Screenshots at 1400, 728 and 390 px wide in both phases with 24 flags and 280-character outcomes, and one under reduced motion. Look at them.

Traps.

- The lab draws the facilitator strip, the Finish confirm and the Close confirm inside the scene. They stay in the command bar.
- The lab leaves out the styled report. It stays here.
- The lab's crew has names and the lab has a player and facilitator switch. Neither is built.
- The lab's celebration is drawn with `animate()` from script. Build it from CSS keyframes.
- The finished note says nothing more can change. T89's Reopen makes that false.
- The lab hard-codes colours and fonts. Take roles from `palette.ts`.
