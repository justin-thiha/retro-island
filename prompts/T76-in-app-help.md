/poteto-mode Build ticket T76 (In-app help and first-run hints) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. One control registry the hint and the help panel both read; the shape is below.
Branch: `t76-in-app-help` off `main`, after T64 and T67.
Read first: `CLAUDE.md` (no em-dashes in UI copy), `tickets.md` sections T76, T64 and T67, `docs/open-decisions.md` D5 (with its amendments) and D17, then `src/app/controls.ts`, `src/app/ControlsHint.tsx`, `src/app/StationPrompt.tsx` (lines 40 to 55), `src/world/toys/GrabKeys.tsx` (lines 60 to 75), `src/world/player/Player.tsx` (line 165), `src/app/inputMode.ts` and T67's `src/toys/extras.ts`.

Context. A player who joins late or forgets a key can find every control and the anonymity rules without asking.

Data shape.

```ts
// src/app/controls.ts: one registry, the single source for the hint and the help
export interface ControlLine { readonly id: string; readonly keys: string; readonly action: string; readonly group: 'move' | 'retro' | 'toys' | 'view'; readonly extra?: Extra }
export const ALL_CONTROLS: readonly ControlLine[];
export function helpLines(extras: Extras): readonly ControlLine[];   // drops lines whose extra is off
export function resetHints(store: () => Store): void;                // clears USED_CONTROLS_KEY (line 51)
```

- Today the keys are spread over `CONTROLS` and `CARRY_CONTROLS` (`controls.ts` lines 6 to 23), `KeyQ` for taking a pebble back (`StationPrompt.tsx` line 48), `KeyG` for grab (`GrabKeys.tsx` line 72), Space to jump (`Player.tsx` line 165) and, once merged, R for emotes (T68). Every one gets a line in `ALL_CONTROLS`, including grab (G), each extra's keys, and Tab for board mode.
- `?` (`e.key === '?'`, which arrives as Shift and Slash) toggles the help panel in explore and board modes, never while typing. A board button opens it too. Escape closes it.
- "Show hints again" in the panel calls `resetHints`, and `ControlsHint` (which keeps `used` in component state) listens for it and shows its lines again.
- The anonymity section, in plain words, built from the rules as they are: other people's card text is hidden until the facilitator reveals a batch; pending counts update every 30 seconds and at each reveal, never live; nobody sees who wrote a card until the facilitator reveals authors, which is one-way and covers every card; moods and votes show only as totals after close, and only with three or more answers.

Files. `src/app/controls.ts` and `controls.test.ts`; `src/app/ControlsHint.tsx`; a `src/app/HelpPanel.tsx` with its CSS; `src/board/Board.tsx` or T64's bar for the button; `src/app/App.tsx` to mount it; `.claude/skills/verify/features/controls-hint.md` and a new `help.md`.

Out of scope. An interactive tutorial or a guided tour. Docs pages (T75).

Verify.

- `npm test`, `npm run typecheck`. Unit tests: every key bound in code has a line (a test that scans the keydown handlers is brittle; instead assert `ALL_CONTROLS` covers a fixed list of codes the test names), lines for an extra drop when it is off, `resetHints` clears the storage key.
- A verify feature, `help`, with its doc: `?` opens the panel in explore and on the board, it lists grab and board mode and the anonymity section, switching an extra off removes its line, typing `?` in a card field does not open it, and after the hint has faded "Show hints again" brings it back.

      node .claude/skills/verify/scripts/verify.mjs help
      node .claude/skills/verify/scripts/verify.mjs controls-hint
      node .claude/skills/verify/scripts/verify.mjs typing-mode

Traps.

- The anonymity copy must match the code, not the plan. Write it from `LIMITS` (`src/retro/rules.ts` lines 42 to 59) so the numbers cannot drift, and review it against `src/retro/project.ts` before merging.
- The ticket says grab is G. G also puts a carried player down and dropped an egg weapon before T55. List G once, with both actions.
- The panel opens over the world in explore mode, which holds pointer lock. Release the lock on open, as the board does, or the panel cannot be scrolled.
