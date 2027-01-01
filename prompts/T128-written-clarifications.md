/poteto-mode Build ticket T128 (Written clarifications) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: yes. One contract crosses the browser and room server: the clarification on the wire and the queued nudge in the room record.
Branch: `t128-written-clarifications` off `main`.
Read first: `CLAUDE.md`, `tickets.md` sections T128 and T72, `docs/open-decisions.md` D5 (amended 31 December 2026), then `server/core.ts` (`nudge`), `server/retro.ts` (`authorOf`), `server/record.ts`, `src/retro/rules.ts` (`onOwnCard`, `card-locked`), `types.ts` (`RevealedCard`, `HoldsPlayerId` guard in the tests), `project.ts`, `src/board/Nudges.tsx`, `src/app/hud/HoverPreview.tsx`, `src/world/stations/CrystalStation.tsx`, `src/retro/notes.ts` and `server/contract.test.ts`.

Context. The clarify ping reaches only a live socket and can only be answered aloud. A short anonymous note on the card lets the quiet or late author answer in writing.

Data shape. `clarifications: Readonly<Record<CardId, string>>` in state, set and cleared by `card/clarify` from the card's author (checked through `authorship`, which never leaves the server), projected on every `PublicCard` as `clarification: string | null`. Pending nudges live in the room record per player and drain into that player's next welcome.

Files. `rules.ts`, `types.ts`, `project.ts` and tests; `server/core.ts`, `record.ts`, `contract.test.ts`; `src/net/protocol.ts` for the welcome's pending nudges; the board panels, the hover preview, the crystal projection, the notes and the report.

Verify. `npm test` and `npm run test:contract` against both hosts. Then two browsers with frame capture:

    node .claude/skills/verify/scripts/verify.mjs cluster

and assert no frame carries an author field on a clarification and no nudge reaches anyone but the author.

Traps. The note is editable after the card is locked (T81 locks text, not the note), but only by the author, and `card-locked` must not be the answer for a stranger's attempt: use `no-such-card`, which says nothing. Record migration: an old record without `clarifications` must load.
