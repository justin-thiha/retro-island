/poteto-mode Build ticket T04 (Board shell) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t04-board-shell` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T04, `docs/design.md` HUD rules. For layout, `reference/src/main.js` function `renderBoard` and `reference/src/style.css`.

Context. The board is the accessibility path, the low-GPU path and the late-joiner path. Every later ticket adds its phase's controls here first. Until T06 lands, the board reads a local store driven by the T02 reducer; after T06, the same store is fed by the room. Components only subscribe and dispatch; no rule lives in a component.

Shape. `src/app/store.ts` exposes `view: PlayerView` and `dispatch(event: RetroEvent)`. A `LocalRoom` adapter applies `reduce` and `project` in the browser so the board works before networking. It makes the local player facilitator, so tests can start the timer. `src/board/` holds `Board`, `PhaseStrip`, `Timer`, `Goal`, and an empty `PhasePanel` slot keyed by phase that later tickets fill.

Build.

- Tab toggles board and world; focus moves into the board and back to the canvas without losing typed input.
- Phase strip shows the six phases and the current one; timer counts down from `view.timer.endsAt`; the goal line comes from a phase table in `src/board/phases.ts` (generic text only, per D1).
- Keyboard only: every control reachable, visible focus, Escape closes the board.
- Usable at 1280 px width.

Out of scope. Phase-specific panels (T10 to T15), the facilitator dock (T07).

Verify. The verify skill opens the board with Tab, tabs through every control, and saves a screenshot with focus visible. It checks the timer counts down by comparing two readings 2 seconds apart.
