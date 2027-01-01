/poteto-mode Build ticket T100 (Monoliths on the gather board) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. The shape is below.
Branch: `t100-gather-monoliths` off `main`, after T98 has merged.
Read first: `CLAUDE.md` (D5, D8, design hand-off rule), `tickets.md` sections T100, T81 and T82, `docs/open-decisions.md` D5, D8 and D22 (with its 20 December 2026 clarification), `art/gather/README.md` and `art/gather/lab.html`, `art/motion/motion.json` (its `reveal` block wins over the lab), `src/board/scene/` (what T98 settled), `src/board/phases/gather/GatherPanel.tsx`, `columns.ts` and `gather.css`, `src/board/phases/pending.ts`, `src/retro/project.ts` (`pending`, `myCards`, `cards`), `src/retro/rules.ts` (`LIMITS`, `card/add`, `card/edit`), `.claude/skills/verify/features/reflections.md` and the `reflections` feature in `.claude/skills/verify/scripts/verify.mjs`.

Context. Today the gather screen is three white columns with a two-row textarea, face-down tiles and cards. The maintainer approved the lab's monoliths: a taller composer, identical blocks for others' pending cards, and a reveal where every block goes blank and flips. Build the lab's look, not its scaffolding.

Data shape. Everything is derived from the view the panel already reads, through `gatherColumns` in `columns.ts`.

```ts
// src/board/phases/gather/monolith.ts, pure and tested
/** Grid columns for `count` monoliths at `width`: one below 560 px, else `count`. Never a fixed three. */
export function monolithColumns(count: number, width: number): number;
/** Blocks to draw for a stepped count: the count, capped. The count line stays exact. */
export function blocksDrawn(count: number): number;
/** Flip order and delay: columns in board order, cards in view order, one fixed gap that shrinks to fit maxTotalMs. */
export function revealPlan(cards: readonly PublicCard[], columns: readonly Column[], motion: { gapMs: number; maxTotalMs: number; flipMs: number }): readonly { id: CardId; delayMs: number }[];
```

- Import `art/motion/motion.json` the way `src/world/look/palette.ts` imports `look.json`. Do not copy its numbers.
- Drive columns from one list (`COLUMNS`) so T82 can widen it. Test four and five.
- Order inside a column stays today's: revealed in view order, then `drafts`, then the blocks.
- The reveal is seen when `view.batches` rises while the panel is on screen. Your own drafts go blank with the blocks. Cards beyond the blocks drawn land blank too, because counts are stepped. On a reload after a reveal, show cards with no flip.
- Open edit at a reveal. `OwnCard` keeps the editor text in local state and unmounts when its draft leaves `myCards`, so the text vanishes. Lift the open editor's text so the panel sees it when the draft id disappears, then show a per-column note (card revealed and locked) with the text to copy and an "Add as a new card" button that dispatches `card/add` for that column and restores the text through `restoreRefused` if refused.

Files. `src/board/phases/gather/GatherPanel.tsx` (rewritten), `columns.ts` and `columns.test.ts`, `monolith.ts` and its test, `gather.css`, the verify feature and its doc. If the wobble needs lowering, `art/motion/lab.html` and `art/motion/motion.json`, approved by the maintainer first.

Out of scope. T82's formats and colours for extra columns, T71's board confetti, T79's 3D motions, and any change to the reducer, projection or wire.

Verify.

- `npm test`, `npm run typecheck`. Unit tests for the three helpers, and `gatherColumns` with four and five columns.
- Extend `reflections`: blocks per column equal the face-down count and land together after a step; every `[data-card-revealed]` has the same HTML on every page after the reveal; an edit left open at the reveal produces the note and the add-as-new path works; the reveal order matches the views.

      node .claude/skills/verify/scripts/verify.mjs reflections

- Screenshots at 1400, 728 and 390 px wide with 140-character cards, 40 or more cards and a full set of blocks, and one under reduced motion. Look at them, and check tall cards do not overlap during the wobble.

Traps.

- The lab's note counts cards written since the last update. The client never has that number and must not show it.
- The lab shows the newest batch on top and puts your drafts first. Keep today's order.
- The lab shuffles with `Math.random` and shows the reveal rule message. The server shuffles and enforces the rule; the command bar says it.
- After T81, `myCards` holds drafts only until reveal-authors, so a revealed card is styled as yours only after that action. The lab models the same rule; keep it.
- The lab hard-codes colours and fonts. Take column colours from `COLUMN_INFO` and the rest from `palette.ts`.
