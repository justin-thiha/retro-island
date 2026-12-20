/poteto-mode Build ticket T35 (Hover HUD card preview) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t35-hover-hud` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T35, `docs/open-decisions.md` D5 (with both 7 October amendments), then `src/world/aim.ts` (T34), `src/world/stations/` (T28) and `src/retro/project.ts`.

Context. Card cubes are too small to read from a step away. Looking at one shows its content in front of the player. The HUD is a window on the player's own projected view: it can never show anything the view does not contain, and it adds no messages.

Shape.

- T28's card cubes join the `interactable` layer as `{ kind: 'card', id }`: your own unrevealed cards use their draft ID, revealed cards their card ID.
- `src/app/hud/CardPreview.tsx` is a DOM overlay just below the crosshair that subscribes to the aim result and looks the ID up in the view. It shows the column, the text, and, once T36 has revealed authors, the initials plate in the author's colour. Your own unrevealed cards add "Only you can see this".
- Hysteresis: show at once on a hit, hide after 150 ms without one, switch at once when the aim moves to a different card.
- Hidden whenever the input mode is not `explore`.
- A solid panel with large type and a maximum width of about 36 characters per line, readable against both the dawn and the golden-hour sky.

Out of scope. The crystal projection (T37). The author data itself (T36 adds it to the view; this ticket renders it when present).

Verify. The verify skill aims at your own pending card, a revealed card and empty ground, with a screenshot each. It sweeps the aim across a cube edge for one second and asserts the overlay changed state at most twice. It asserts the overlay's DOM never contains another player's unrevealed card text.
