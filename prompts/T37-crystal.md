/poteto-mode Build ticket T37 (Crystal projection) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t37-crystal` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T37, `docs/open-decisions.md` D11 (with its amendment), then `src/retro/`, `src/world/stations/` (T28), `src/world/aim.ts` (T34) and `src/board/`.

Context. In the discussion stage, the group needs one card everyone can read at once. Any player can put a revealed card on the crystal; it projects as a large card floating above the island. It is display only: the dock still runs topics and timers (T13).

Shape.

- `RetroState` gains `crystal: CardId | null`. Events `crystal/place { card }` and `crystal/clear {}` from any present player, accepted only for revealed cards. Placing replaces whatever was there. Add the rules to `src/retro/` with tests. The view carries `crystal`; the content comes from the view's cards.
- Board: every revealed card gets a "Project" control that sends `crystal/place`. The crystal station's interact opens the board on a picker of revealed cards grouped by theme, plus "Clear". This keeps one flow per action, as T28 requires. T39 later lets a player carry a cube there by hand; it sends the same event.
- World: a crystal station in the registry near the discussion station. While projected, the card's cube sits in the crystal's socket; when replaced or cleared, it animates back to its tower.
- Projection: a large card high enough to read from every station, theme name small above the text, author plate if T36 has revealed authors. Text uses SDF (`drei` `Text`), and the card billboards around the vertical axis toward each viewer. A beam from the crystal to the card: additive cone, scrolling noise, a slight flicker, and a fresnel edge on the card. The beam respects T22's automatic quality drop.

Out of scope. Carrying cubes by hand (T39). Topic timers (T13).

Verify. Unit: placing a draft or unknown card is rejected; placing replaces; clear empties. Live with two contexts: A projects card X and both screenshot it; B projects card Y and both see X return to its tower; clear removes the projection for both.
