/poteto-mode Build ticket T92 (Any theme can be a topic) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t92-any-theme-topic` off `main`, after T63.
Read first: `tickets.md` sections T92 and T63, `docs/open-decisions.md` D5 and D21, `src/retro/agenda.ts` (`mayStart`), `rules.ts` (`topic/start`), `src/board/phases/vote/VotePanel.tsx`, and the run sheet if T64 has merged.

Context. D21: the vote ranking suggests the order, but an urgent theme with few votes must still be discussable.

Data shape. None. `mayStart` and the `not-on-agenda` code go; `topic/start` still requires voting closed (D5).

Verify. `npm test` for starting a zero-vote theme after voting closes and refusing it while open. Extend `voting`:

    node .claude/skills/verify/scripts/verify.mjs voting
