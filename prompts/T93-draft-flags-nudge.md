/poteto-mode Build ticket T93 (Draft flags on the summit and the nudge at four) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t93-draft-flags-nudge` off `main`, after T88.
Read first: `CLAUDE.md` (design hand-off rule), `tickets.md` sections T93 and T88, `docs/open-decisions.md` D21, `src/world/stations/layout.ts` (`flags`), `fixtures.tsx`, `art/motion/motion.json`, `ActionsPanel.tsx`, and the run sheet if T64 has merged.

Context. Today the island plants a flag only for planted actions, so a room that agrees an action sees nothing happen on the summit. D21 also asks for a gentle note at the fourth action or experiment.

Data shape. `Flag` gains `furled: boolean`. The nudge is derived: a pure `nudgeAtFour(actions)` in `src/retro/` that the board and run sheet read, plus a facilitator-only `nudge/dismiss` event if the dismissal must be shared.

Verify. Layout test for drafts in the rings; a test for the nudge count ignoring insights. Extend `flags`:

    node .claude/skills/verify/scripts/verify.mjs flags

plus a `--gpu` run for the unfurl.

Traps. Use the spring and timing from `motion.json`; never restyle in code.
