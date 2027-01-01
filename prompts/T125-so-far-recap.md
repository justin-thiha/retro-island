/poteto-mode Build ticket T125 (So far: the running recap on the board) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t125-so-far-recap` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T125, `docs/open-decisions.md` D5, then `src/retro/notes.ts` (`printedNotes`, `finishedNotes`), `src/retro/project.ts` (what a view holds), `src/board/PhasePanel.tsx`, `board.css`, and `src/board/phases/vote/vote.ts` (`ranking`).

Context. A late joiner gets a phase strip and a one-line goal. The notes module already knows how to describe a retro; the recap is the same description, live, cut at the current phase.

Data shape. A pure `soFar(view: PlayerView): Recap` beside the notes builders, returning sections in phase order with room totals only; a `<SoFar>` block above the phase panel, collapsible, open on the first board open after a join past Set the context (a client-store flag, remembered for the session).

Files. `src/retro/notes.ts` or a new `recap.ts` with a test; `src/board/SoFar.tsx`; `PhasePanel.tsx`; `board.css`.

Verify. `npm test` per phase. Then join a second browser mid-retro and read the block:

    node .claude/skills/verify/scripts/verify.mjs shared-retro

Traps. Nothing per person (D5): the mood histogram only when the notes would show it, no pending counts, no pebble positions before voting closes.
