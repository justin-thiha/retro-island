/poteto-mode Build ticket T28 (The world reflects retro state) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t28-world-state` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T28, `docs/design.md` World table, `docs/open-decisions.md` D10 and D11, then `src/world/`, `src/board/` and `src/app/store.ts`. For geometry and placement, `reference/src/main.js` (stations, `towerPos`, `mw`, `gather`).

Context. The world is a second view of the projected state. It never holds retro logic and never shows more than the view contains. Placeholder geometry is the deliverable here; T19 swaps art in later behind the same components.

Shape. A station registry in `src/world/stations/registry.ts`, one entry per station: `{ id, phase, position, radius, label, Render, open(view) }`. Interacting with E inside a station's radius opens the board on that phase's panel slot from T04, so there is one flow per action. Panels that later tickets have not built yet show the slot's empty state; nothing is duplicated here. A station whose phase is not current shows "Opens in <phase name>" instead.

Render from the view:

- Gather: face-down blocks at each monolith from the view's per-column counts plus your own cards, and revealed cards as readable blocks. Use instancing.
- Card cubes join T34's `interactable` layer so T35 can preview them.
- Cluster and vote: one tower per theme, height by card count. Before voting closes, each player sees only their own pebbles on towers; at close, every tower's full stack drops in at once.
- Discussion: a brazier at the current topic's tower that burns down with its timebox.
- Actions: a flag per planted action at the summit.
- A tall light beam at the current stop, visible from anywhere.
- When T07's `teleport` message arrives, play a horn and fade the camera. T07 owns the teleport itself.

Out of scope. Final art (T19), the character (T31), the sky timing (T19).

Verify. The verify skill walks a player to each station in the wrong phase and screenshots the "Opens in" label, then advances phases and screenshots blocks, towers, pebbles and flags matching the board's state. Frame capture is unchanged by this ticket; confirm the world reads only the view.
