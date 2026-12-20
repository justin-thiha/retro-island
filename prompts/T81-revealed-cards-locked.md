/poteto-mode Build ticket T81 (Revealed cards look the same to everyone until authors are revealed) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. The shape below is a subtraction from the projection plus one reducer guard, and it needs no new wire message.
Branch: `t81-revealed-cards-locked` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T81 and the Release 2 gates table, `docs/open-decisions.md` D5 with both 7 October amendments, `docs/audits/release-2-qa.md` finding 9, then the code below.

Context. T81 is one of the four conditions of gate R1. The QA audit found that a writer's own revealed cards keep Edit and Delete and a different style, so a facilitator who shares their board shows the room which cards are theirs. The D5 rule this ticket enforces: once a card is revealed, its edit and delete are locked for everyone, its writer included, until the facilitator runs reveal-authors. After reveal-authors the writer may edit and delete their own revealed cards again, as today. The server enforces this through the projection, so no client ever has to choose what not to draw.

It may merge before R1 holds, as the playbook's gate step says. Open the PR; the maintainer merges it.

Data shape. Nothing new in `RetroState`. The latch already exists: `authorsRevealed` in `src/retro/types.ts` lines 191 to 192.

- Reducer: `onOwnCard` in `src/retro/rules.ts` lines 189 to 202 serves `card/edit` (lines 281 to 295) and `card/delete` (lines 296 to 313). For a `revealed` ref, check the latch before ownership: while `authorsRevealed` is false, refuse every edit or delete of a revealed card with one new code, `card-locked`, whoever sends it. Checking the latch first means the answer never depends on who wrote the card, so it cannot be used to probe authorship. Drafts are unchanged.
- Projection: `myCards` in `src/retro/project.ts` lines 218 to 226 lists the viewer's revealed cards. While the latch is off, list drafts only. Once it is on, list revealed cards again as today. This one change removes the writer's own styling everywhere that reads `myCards`: `src/board/phases/gather/columns.ts` line 14 (the `own` map behind `OwnCard`), and `src/world/stations/cubeColour.ts` lines 26 to 36 (own revealed cubes taking the viewer's colour). The hover preview in `src/app/hud/preview.ts` lines 60 to 66 already treats only drafts as the viewer's own.
- Wire: add `card-locked` to `RejectionMap` in `src/retro/types.ts` lines 316 to 355, to `REASON_CODES` in `src/net/protocol.ts` lines 249 to 260, and give it plain words in `src/board/rejections.ts`, whose `MESSAGES` record fails to compile until it has them.
- Copy: `LANDS_FACE_DOWN` in `src/board/phases/gather/GatherPanel.tsx` line 12 tells writers before the reveal that a revealed card is locked until the facilitator reveals authors. Keep the existing promise that authors may be shown.

Files. `src/retro/rules.ts`, `src/retro/project.ts`, `src/retro/types.ts`, `src/net/protocol.ts`, `src/board/rejections.ts`, `src/board/phases/gather/GatherPanel.tsx`, their tests (`src/retro/reduce.test.ts`, `src/retro/project.test.ts`), and the verify features below. The cluster and vote panels (`src/board/phases/cluster/ClusterPanel.tsx`, `src/board/phases/vote/VotePanel.tsx`) read `view.cards` and hold no own-card branch today; confirm that and change nothing there unless the DOM comparison finds a difference.

Out of scope. Initials on cluster cards after reveal-authors (T66). Any change to batching, fresh IDs or stepped counts.

Verify.

1. `npm test` and `npm run typecheck`. Reducer tests: before the latch, the writer and another player each get `card-locked` for edit and delete of a revealed card, in gather and in cluster; after `authors/reveal`, the writer's edit and delete are accepted and another player still gets `no-such-card`. Projection tests: `myCards` holds no revealed ref before the latch and holds the writer's revealed refs after it.
2. Update `reflections` (`.claude/skills/verify/features/reflections.md`, function `reflections` in `.claude/skills/verify/scripts/verify.mjs`): after the first reveal it currently asserts controls on each page's own cards (feature file line 32). Change that to no `[data-card-action]` on any revealed card, and add the DOM comparison the ticket asks for: for one revealed card, the outer HTML of its element on the writer's board and on another player's board are equal, in gather, cluster and vote, and for `[data-preview]` on the same card.
3. Update `reveal-authors` so that after the action the writer's own revealed cards show Edit and Delete again.
4. Run, from the repo root:

       node .claude/skills/verify/scripts/verify.mjs reflections
       node .claude/skills/verify/scripts/verify.mjs reveal-authors
       node .claude/skills/verify/scripts/verify.mjs author-cubes
       node .claude/skills/verify/scripts/verify.mjs card-preview
       node .claude/skills/verify/scripts/verify.mjs cluster

   Add `--gpu` runs once T74 has merged. The playbook's frame capture applies, because the projection changes: no frame before `authors/reveal` lists a revealed ref in `myCards`.

Traps.

- Do not hide the controls in the component and keep the revealed refs in `myCards`. The client would still know which cards are its own, and the world cube colour would still give the writer away.
- `author-cubes` asserts that a viewer's own revealed cubes take the viewer's colour. That stops being true before reveal-authors; change the assertion deliberately and say why in a log row.
- Do not reuse `no-such-card` for the lock. The writer would read "this card does not exist" for a card on the board.
