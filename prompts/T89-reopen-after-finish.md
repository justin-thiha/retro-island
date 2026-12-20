/poteto-mode Build ticket T89 (Reopen after Finish, and notes before it) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. One phase transition in the reducer and a download button.
Branch: `t89-reopen-after-finish` off `main`, after T88.
Read first: `CLAUDE.md`, `tickets.md` sections T89, T88 and T38, `docs/open-decisions.md` D10, D16 and D21, then `src/retro/rules.ts` (`phase/back`, `retro/finish`), `src/retro/types.ts` (`Phase`, `OPEN`), `src/dock/sections.tsx` (notes download and close room) or T64's run sheet if merged, and `src/report/reportFile.ts`.

Context. D21 amends D10: `done` is read-only today, so a mistake spotted on the printout is permanent, and notes exist only after Finish while closing the room deletes everything.

Data shape. No new state. `phase/back` gains the edge `done` to `actions`; `finish` stays set until the next `retro/finish` replaces it. The notes builder already takes the view; it needs a `draft: boolean` for the file label.

Files. `src/retro/rules.ts` and `reduce.test.ts`; the dock or run sheet; `src/retro/notes.ts`; `src/report/reportFile.ts`.

Verify. `npm test`: back from done keeps actions and header; finish again replaces the time. Extend the `finish` verify feature: finish, reopen, edit an outcome, finish, and the printout shows the edit.

    node .claude/skills/verify/scripts/verify.mjs finish

Traps. The world's summit printout and the sky both read `finish`; check both after a reopen.
