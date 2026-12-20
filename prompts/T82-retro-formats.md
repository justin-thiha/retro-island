/poteto-mode Build ticket T82 (Retro formats beyond three columns) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: yes. `COLUMNS` is a compile-time union that a dozen modules key records by; making it room data changes the reducer, the projection, the wire and the world together.
Branch: `t82-retro-formats` off `main`, after T63 and T72.
Read first: `CLAUDE.md` (D5, D8, design hand-off rule), `tickets.md` sections T82 and T63, `docs/open-decisions.md` D5 and D16, `art/island/look.json` (palette lines 29 to 31, meadow props line 252), T63's setup component and `src/retro/agenda.ts`, then `src/retro/types.ts` (lines 29 to 30, 67, 74 to 95, 233), `src/retro/rules.ts` (lines 89 and 271 to 290), `src/retro/project.ts` (lines 35, 45 and 209 to 216) and `server/record.ts`.

Context. The facilitator picks a format in setup: went well, to improve, questions (today's), start stop continue, 4Ls, mad sad glad, sailboat, or starfish. The monoliths, the board's columns, the exports and the notes all follow.

Data shape, for `architect` to attack.

```ts
// src/retro/formats.ts
export type ColumnId = string & { readonly __column: true };
export interface ColumnSpec { readonly id: ColumnId; readonly label: string; readonly question: string; readonly role: ColumnRole }
export type ColumnRole = 'col1' | 'col2' | 'col3' | 'col4' | 'col5'; // keys into look.json's palette
export const FORMATS: Readonly<Record<FormatId, { readonly name: string; readonly columns: readonly ColumnSpec[] }>>;
export type FormatId = 'classic' | 'startStopContinue' | 'fourLs' | 'madSadGlad' | 'sailboat' | 'starfish';
// RetroState
readonly format: { readonly id: FormatId; readonly columns: readonly ColumnSpec[] }; // 3 to 5 columns
// event
'format/set': { readonly format: FormatId };
```

- `classic` keeps today's IDs (`well`, `improve`, `ask`), so a card stored before this ticket still names a real column. `decodeRecord` (`server/record.ts` lines 32 to 50) fills a missing `format` with `classic`.
- `format/set` is facilitator only and refused with a new code (for example `format-locked`) once any draft or revealed card exists. Add the code to `RejectionMap` (`types.ts`), `REASON_CODES` (`src/net/protocol.ts`) and the board's rejection copy.
- `card/add` (`rules.ts` line 271) checks `e.column` against `s.format.columns`; the codec (`src/net/retroCodecs.ts` line 60) accepts any short string and leaves the check to the rule.
- `ColumnCounts` (`types.ts` line 67), the pending snapshot (lines 74 to 79), `byAuthor` in `rules.ts` line 89 and `pendingCounts` in `project.ts` lines 209 to 216 key by the room's columns, every column present with zero.
- `PlayerView` gains `format` (public). Every hard-coded label map reads it instead: `COLUMN_INFO` (`src/board/phases.ts` line 36), `COLUMN_LABEL` in `VotePanel.tsx` line 12, `ClusterPanel.tsx` line 24 and `src/retro/notes.ts` line 20, `COLUMN_ROLE` (`src/world/look/palette.ts` line 36), the gather columns (`src/board/phases/gather/columns.ts` and `GatherPanel.tsx` line 33), the hover preview (`src/app/hud/preview.ts` line 8) and the crystal (`src/world/stations/CrystalStation.tsx` lines 71 and 125).
- The meadow: `MONOLITH_LOCAL` (`src/world/stations/layout.ts` lines 55 to 59) places exactly three. It becomes a placement per column count (3, 4, 5), and each monolith shows its column's label.

Design first. look.json has three column colours and a three-monolith meadow. Add the five column roles and the 4 and 5 monolith placements to `art/island/look.json` through `art/island/lab.html`, with a reference render per count, before any code reads them. The board's darker column colours (`COLUMN_INFO`) come from the same roles.

Files. `src/retro/formats.ts` and test; `src/retro/types.ts`, `rules.ts`, `initial.ts`, `project.ts`, `notes.ts`, `export.ts` and their tests; `src/net/retroCodecs.ts`, `src/net/protocol.ts` and tests; `server/record.ts` and `server/record.test.ts`; T63's setup step; the board and world modules listed above; `art/island/look.json`, `art/island/lab.html` and the meadow reference; T80's `src/retro/miro.ts` if it has merged.

Out of scope. Custom formats typed by the facilitator. Changing the format after the first card. Formats with more than five columns.

Verify.

- `npm test`, `npm run typecheck`, T72's contract suite. Reducer and projection tests for two formats (classic and one with five columns): cards land in format columns, pending counts carry every column, a card in an unknown column is refused, `format/set` after the first card is refused, other players' text stays hidden in both. Record test: a record with no `format` loads as classic and its cards keep their columns.
- Verify, with the playbook's frame capture:

      node .claude/skills/verify/scripts/verify.mjs reflections
      node .claude/skills/verify/scripts/verify.mjs reveal-authors
      node .claude/skills/verify/scripts/verify.mjs cluster
      node .claude/skills/verify/scripts/verify.mjs world-state
      node .claude/skills/verify/scripts/verify.mjs finish
      node .claude/skills/verify/scripts/verify.mjs setup

  Add a `formats` case (in `setup` or its own feature): pick starfish, write a card in each of the five columns, and screenshot the meadow's five monoliths and the board's five columns, with `--gpu` against T74's baseline.

Traps.

- Pending counts per column are public. A five-column room still steps them on the 30-second snapshot; do not add a per-column timer.
- The look.json change redeploys the Worker on merge. Merge outside a retro, and remember a client built before this ticket cannot read a `format` it does not know; ship the client tolerance first if the frame shape changes (see T55's two-PR order).
- `Column` is used as a record key type in a dozen places. Let the compiler find them: change the type first and fix every error rather than grepping.
