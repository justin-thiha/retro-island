/poteto-mode Build ticket T102 (The wall on the vote board) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. The shape is below.
Branch: `t102-vote-wall` off `main`, after T98 has merged.
Read first: `CLAUDE.md` (D5, D8, design hand-off rule), `tickets.md` sections T102, T71, T85 and T92, `docs/open-decisions.md` D5, D8 and D22 (with its 20 December 2026 clarification), `art/vote/README.md` and `art/vote/lab.html`, `src/board/scene/` (what T98 settled), `src/board/phases/vote/VotePanel.tsx`, `vote.ts`, `vote.test.ts` and `vote.css`, `src/board/Topic.tsx`, `src/retro/project.ts` (`VotesView`, `votesView`), `src/retro/agenda.ts` (`tieRule`, `agenda`), `src/retro/plan.ts` (`PLAN_BOUNDS`), `src/retro/runsheet.ts` (`everyone`, the vote check), `.claude/skills/verify/features/voting.md` and the `voting` feature in `.claude/skills/verify/scripts/verify.mjs`.

Context. Today the vote screen is a list of themes with two buttons each, then a ranked list once voting closes. The maintainer approved the lab's wall: while voting is open nothing but your own pebbles and one room count reaches the screen, and the close is one break followed by the stacks. Build the lab's look, not its scaffolding.

Data shape. Everything is derived from `view.votes`, `view.rules`, `view.themes`, `view.cards` and `view.topic`.

```ts
// src/board/phases/vote/vote.ts, extended, pure and tested
/** Pebbles drawn in a stack: the tally, capped. The number beside it stays exact. */
export function stackHeight(tally: number): number;
/** Plinth columns for `count` themes at `width`; one compact list at 560 px and under. */
export function plinthColumns(count: number, width: number): number;
```

- `votes.spent` counts non-removed players who have all `rules.pebbles` down, not pebbles dropped. The copy reads "n of m people have dropped all their pebbles", m being `everyone` from the run sheet. Name nobody.
- While `votes.kind === 'open'` render no tally, order or standing, not even hidden. Keep plinths in `view.themes` order so nothing re-sorts as votes arrive. The verify `hidden` step scans frames; this ticket adds a DOM scan.
- Play the break only when the panel was already mounted with `kind: 'open'`, the board is open at that moment, and the view then turns `closed`. A first render, a reload and a close seen with the board hidden show the result at once.
- Stack pebbles are identical. `votes.mine` stays in the view after the close; do not use it to mark yours.
- The running topic comes from `view.topic` and `view.cards`. The timer stays `TopicBanner`'s; draw no second clock. Keep room in the layout for T92's "More themes" and T85's notes.
- Hand slots follow `rules.pebbles` (1 to 10) and the per-theme cap `rules.maxOnOneTheme`. Reuse `stackCopy`, `STANDING_LABEL`, `tieRule` and `picksLeft`.

Files. `src/board/phases/vote/VotePanel.tsx` (rewritten), `vote.ts` and `vote.test.ts`, `vote.css`, the verify feature and its doc.

Out of scope. The 3D tally cover (T71), T92 and T85's content, the facilitator's controls, and any change to the reducer, projection or wire.

Verify.

- `npm test`, `npm run typecheck`. Unit tests for `stackHeight` (zero, small, at the cap, 160) and `plinthColumns`.
- Extend `voting`: while open, the page's text holds none of the other players' pebbles or tallies, and the room-count copy names pebbles per person; the shards exist after a live close and not after a reload; at 390 px the hand stays visible while the list scrolls; the existing `board`, `ranking`, `topic` and `t50` steps still pass.

      node .claude/skills/verify/scripts/verify.mjs voting

- Screenshots at 1400, 728 and 390 px wide with 20 themes, 40-character names and 10 pebbles, and one under reduced motion. Look at them.

Traps.

- The lab's room line says "have voted. The wall can come down." when everyone has spent. Say what the number counts instead.
- The lab puts Start buttons on plinths, its own `agenda`, a topic clock, and a hand of three. The product uses the command bar's controls, `view.votes.agenda`, the banner and `view.rules`.
- The lab marks nothing about your pebbles after the close, which is right. Do not add a marker.
- The lab hard-codes colours and fonts. Take roles from `palette.ts` and column colours from `COLUMN_INFO`.
