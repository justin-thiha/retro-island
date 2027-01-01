/poteto-mode Build ticket T101 (Lagoon on the cluster board) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. The shape is below.
Branch: `t101-cluster-lagoon` off `main`, after T98 has merged.
Read first: `CLAUDE.md` (D5, D8, design hand-off rule), `tickets.md` section T101, `docs/open-decisions.md` D5, D8, D11 and D22 (with its 20 December 2026 clarification), `art/cluster/README.md` and `art/cluster/lab.html`, `src/board/scene/` (what T98 settled), `src/board/phases/cluster/ClusterPanel.tsx`, `cluster.ts`, `cluster.test.ts` and `cluster.css`, `src/board/Nudges.tsx` and `src/board/Hud.tsx`, `src/retro/rules.ts` (`theme/create`, `theme/rename`, `theme/merge`, `card/assign`, `clarify/ping`, `pruneEmpty`), `.claude/skills/verify/features/cluster.md` and the `cluster` feature in `.claude/skills/verify/scripts/verify.mjs`.

Context. Today the cluster screen is a loose area and theme boxes with draggable cards, and a Move to menu on every card for the keyboard. The maintainer approved the lab's lagoon: cards on a beach, themes as islets with editable signs, and a pick-up route. Build the lab's look, not its scaffolding.

Data shape. Everything is derived from the view, through `clusterGroups` and `dropEvent`. The held card is local state.

```ts
// src/board/phases/cluster/cluster.ts, extended, pure and tested
/** The theme a number key means: the nth theme in view order for "1" to "9", else null. */
export function themeForKey(view: PlayerView, key: string): ThemeId | null;
/** What a held card can do: each theme, New theme, the beach and pairing, with its DropTarget. The targets `moveOptions` has today. */
export function holdTargets(view: PlayerView, card: CardId): MoveOption[];
/** Islet scale from its card count: flat from five cards. */
export function isletScale(cards: number): number;
```

- Every route (click, number, N, B, pairing, drag) ends in `dropEvent(view, card, target)`. A null event sends nothing and says so.
- Keys: 1 to 9, N, B, Escape. Handle them on the scene root, not on `window`, and ignore them while typing, with a modifier, or with nothing held. Escape while holding must `stopPropagation` as the gather editor does, or `Board.tsx` closes the board.
- A teammate's move re-renders from the view. Keep each card's element and the sign's local text, as the lab's `sync` does and `ThemeName` already does for its input. Never clear the held card, focus, scroll or a half-typed name.
- Keep the notice in the HUD. `Nudges` already shows it in `Hud`, even with the board open, so do not add the lab's strip copy.
- Beyond nine themes, keys stop at 9. The strip points to clicking or tabbing to the rest.

Files. `src/board/phases/cluster/ClusterPanel.tsx` (rewritten), `cluster.ts` and `cluster.test.ts`, `cluster.css`, the verify feature and its doc.

Out of scope. The 3D towers, T79's motions, the HUD's notice, and any change to the reducer, projection or wire.

Verify.

- `npm test`, `npm run typecheck`. Unit tests for `themeForKey` (1 to 9, ten themes, other keys), `holdTargets` (matches `moveOptions`, offers no New theme to a lone card) and `isletScale` (flat from five).
- Update `cluster`: the keyboard, solo and race steps used `[data-card-move]` and must use the pick-up route. Add a teammate's move during a hold and during a half-typed name, and check the drag step still passes.

      node .claude/skills/verify/scripts/verify.mjs cluster

- Screenshots at 1400, 728 and 390 px wide with 20 themes, 60 cards, 40-character names and 140-character cards, and one under reduced motion. Look at them.

Traps.

- The lab reimplements the reducer (`apply`, `defaultName`) and picks teammates' moves with `Math.random`. Use `dropEvent` and `defaultThemeName`.
- The lab's asker flag and notice are scaffolding. The asker sees "Asked" for every card for 3 seconds; the notice names the card only when the room did, as today.
- A move that empties a theme removes it (`pruneEmpty`). Do not keep an empty islet.
- The lab hard-codes colours and fonts. Take column colours from `COLUMN_INFO` and the rest from `palette.ts`.
