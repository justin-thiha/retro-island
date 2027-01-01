/poteto-mode Build ticket T127 (Undo your own delete, confirm a merge, save before closing) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t127-undo-delete-confirm-merge` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T127, then `src/board/phases/gather/GatherPanel.tsx` (`OwnCard`, the delete button, `restoreRefused`), `src/board/phases/pending.ts`, `src/board/phases/cluster/ClusterPanel.tsx` (the Merge into select), `src/board/Hud.tsx` (the live region), `src/facilitator/copy.ts` and `confirm.ts` (the Close room confirm) and the `reflections` and `cluster` verify features.

Context. Delete and merge are the two destructive actions a participant takes alone, and both are instant. Close room confirms, but offers no way to save the report first.

Data shape. No reducer change. A client-side undo entry (column, text, expires at) held in the client store for 5 seconds; undo dispatches `card/add`. The merge select becomes a two-step: pick, then a confirm row naming both themes and their card counts. The Close room confirm gains a primary Save report and close that runs the report download, then `room/close`.

Files. `GatherPanel.tsx`, `ClusterPanel.tsx`, `clientStore.ts`, `board.css`, `src/facilitator/copy.ts`, `confirm.ts` and the console's close action, a toast component shared with the HUD's rejection line.

Verify. `npm test` for the undo entry's expiry logic. Then:

    node .claude/skills/verify/scripts/verify.mjs reflections
    node .claude/skills/verify/scripts/verify.mjs cluster
    node .claude/skills/verify/scripts/verify.mjs lifecycle

Traps. Undo must be dropped on a phase change and when the room refuses the re-add (the phase closed). Keyboard: the toast's button must be reachable without leaving the composer.
