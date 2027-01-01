/poteto-mode Build ticket T126 (Done signals) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t126-done-signals` off `main`.
Read first: `CLAUDE.md`, `tickets.md` sections T126 and T62, `docs/open-decisions.md` D5 and D16, then `src/retro/rules.ts` (`mood/log` as the model for a per-player flag; `phase/advance` and `phase/back` for clearing), `types.ts`, `project.ts` (`votes.spent` for a room total), `src/retro/runsheet.ts` from T62, `src/board/Hud.tsx` and the gather and vote panels.

Context. People cannot say they are done without unmuting, and the facilitator's only pulse counts away players and treats three pebbles as readiness.

Data shape. `done: Readonly<Record<PlayerId, Phase>>` in state, written by `done/set` (records the current phase) and `done/clear`, emptied by any phase change; projected as `done: { count: number; of: number }` over present players whose recorded phase is the current one. Allowed in `gather` and `vote` only.

Files. `rules.ts`, `types.ts`, `project.ts` and their tests; `runsheet.ts` reads it for Gather and Vote readiness; a HUD chip and a Done button in `GatherPanel.tsx` and `VotePanel.tsx`.

Verify. `npm test`. Then:

    node .claude/skills/verify/scripts/verify.mjs shared-retro

with two browsers: one presses Done, the other sees 1 of 2; Advance clears it.

Traps. A player going away must drop from both numbers at once (`player/presence`), or the count reads as stuck.
