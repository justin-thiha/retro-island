/poteto-mode Build ticket T98 (Campfire on the context board) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. The shape is below.
Branch: `t98-campfire-board` off `main`.
Read first: `CLAUDE.md` (D5, D8, design hand-off rule), `tickets.md` section T98, `docs/open-decisions.md` D1, D5, D8 and D22, `art/context/README.md` and `art/context/lab.html` (concept A, marked chosen), `src/board/ContextPanel.tsx`, `src/board/moods.ts`, `src/board/board.css`, `src/world/Campfire.tsx`, `src/retro/project.ts` (`MoodView`), `src/retro/rules.ts` (`mood/log`, `moods/close`, `LIMITS`), `src/retro/runsheet.ts` (the moods pulse and `everyone`), `.claude/skills/verify/features/campfire.md` and the `campfire` feature in `.claude/skills/verify/scripts/verify.mjs`.

Context. Today the context screen is three stacked blocks and a row of mood buttons. The maintainer picked concept A in the lab: one campfire scene where tossing a log on is the mood check. Build the lab's look, not its scaffolding.

Data shape. Everything is derived from the view the panel already reads.

```ts
// src/board/campfire.ts, pure and tested
export const MAX_LOGS = 24;
/** 0 to 1: logged over everyone, clamped. 1 reads as a full blaze. */
export function blaze(logged: number, everyone: number): number;
/** Which stack each drawn log goes to once a histogram exists. Not a function of arrival order. */
export function stacks(histogram: Histogram): readonly Mood[];
```

- `everyone` is what the command bar's moods pulse uses (`view.players.length`, see `runsheet.ts`). A removed player's mood stays, so `logged` can exceed it; clamp.
- Draw `min(logged, MAX_LOGS)` logs, as `Campfire.tsx` does. Log slots are client-local and the panel keeps one for your own mood, so a change moves that log and adds none.
- While open, `mood.kind === 'open'` gives only `logged` and `mine`. Every log is plain wood (`PALETTE.wood`), your own too once it lands. Teammates' logs start from one fixed point with one motion.
- Closed with a histogram: five labelled stacks with counts, colours from `MOOD_INFO`. Closed with `histogram: null`: no count is sent, so keep the logs already drawn, and after a reload show a neutral fire with no number.
- Click, keyboard and drag all call the same `dispatch({ type: 'mood/log', mood })`. Keep the buttons real `<button>` elements with `data-mood`, `aria-pressed` and `disabled`; drag is a pointer layer on top.
- Motion is CSS transitions switched by state classes. No library. Under `prefers-reduced-motion` skip travel and show the end state. Stop the flame's loop while the board is hidden (`.board[hidden]` keeps the panel mounted).

Files. `src/board/ContextPanel.tsx` (rewritten), `src/board/campfire.ts` and its test, `src/board/board.css`, the shared scene pieces in `src/board/scene/` (new, see below), the verify feature and its doc, and `art/context/` renders if you take new ones.

Shared pieces. T99 to T103 reuse what this ticket settles, so put it in `src/board/scene/` and keep it small: the scene that fills the board body, the sign and tray styles, palette use through `src/world/look/palette.ts`, and one reduced-motion check. The campfire's own art stays in `src/board/campfire.ts` and `ContextPanel.tsx`.

Out of scope. The 3D campfire (T79 owns its "catch" motion), sound (T96), the other board screens (T99 to T103, which build on the shared pieces above), and any change to the reducer, projection or wire.

Verify.

- `npm test`, `npm run typecheck`. Unit tests for `blaze` (zero, partial, equal, over) and `stacks` (right counts per mood, same output for the same histogram, not a sort by arrival).
- Extend the `campfire` feature: drag and keyboard send the same event as a click; a change of mood leaves the log count unchanged for every board; a close with two logged shows the plain fire and today's message; the existing frame assertions still pass.

      node .claude/skills/verify/scripts/verify.mjs campfire

- Screenshots at 1400, 728 and 390 px wide, with the longest purpose and icebreaker the rules allow, and one under reduced motion. Look at them.
- D22 allows plain CSS transitions for board state changes; the maintainer confirmed this on 20 December 2026 and `docs/open-decisions.md` D22 records it. GSAP still drives authored timelines and the 3D world. T94's gate takes over when it lands.

Traps.

- The lab sorts logs into stacks with `Math.random`, and drops a coloured flash on your own log for 450 ms. Both are scaffolding. Colour appears only after close, and a stack assignment must not follow arrival order or who sent a log (D5).
- Do not add a "Be candid and kind" line. T63 moved it into the purpose field's placeholder.
- The lab hard-codes colours and fonts. Take roles from `palette.ts`, not copied hex values.
- A frame that arrives after the check closes without a histogram carries no count. Do not read `logged` there.
