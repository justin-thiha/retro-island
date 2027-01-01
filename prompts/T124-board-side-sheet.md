/poteto-mode Build ticket T124 (The board as a side sheet over the island) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. The input mode machine and the retro state are untouched; this is layout.
Branch: `t124-board-side-sheet` off `main`.
Read first: `CLAUDE.md`, `tickets.md` sections T124, T59 and T98 to T103, `docs/open-decisions.md` D25, then `src/board/Board.tsx`, `board.css`, `src/app/inputMode.ts`, `src/app/App.tsx` (`Island`), the command bar T64 built (`src/facilitator/`), every themed board under `src/board/phases/` and its lab under `art/` for width, and the `board-shell` verify feature.

Context. The board covers the island (`position: fixed; inset: 0` over a dimmed canvas), so every write happens with the room out of sight. D25 keeps writes on the board and keeps the island visible. The six themed boards (T98 to T103) were laid out at up to 1400 px; each lab gains a 480 px variant first, then the code follows it, per the design hand-off rule.

Data shape. None. A `sheet` layout class at 480 px on the right above 900 px wide, full screen below; the canvas keeps its size and the sheet floats over it.

Files. `Board.tsx`, `board.css`, `src/board/scene/scene.css` and each board's stylesheet that assumes full width (the monoliths' columns stack; the lagoon's groups go single column), the labs under `art/` for the 480 px variants, `src/app/StationPrompt.tsx` if the E prompt text changes.

Verify. Screenshot every phase at both widths. Then:

    node .claude/skills/verify/scripts/verify.mjs board-shell
    node .claude/skills/verify/scripts/verify.mjs typing-mode

Measure draw calls with the sheet open and closed through `window.__drawsOf`; they must match.

Traps. The boards were designed for the full width; stack them, do not shrink the text, and change a look only in its lab first. drei `Html` name tags must stay under the sheet (T66 hides them under the board; keep that).
