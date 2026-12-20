/poteto-mode Build ticket T65 (Facilitator link recovery and reclaim) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: yes. Reclaim changes how a connection becomes a player, which T08 set as identity's contract.
Branch: `t65-link-recovery` off `main`, after T64 and T72.
Read first: `CLAUDE.md`, `tickets.md` sections T65 and T64, `docs/open-decisions.md` D3 and D5, `docs/audits/release-2-qa.md` findings 6 and 14, `prompts/T08-join-reconnect-lifecycle.md`, then `src/app/identity.ts`, `src/net/links.ts`, `src/app/JoinScreen.tsx`, `src/app/App.tsx` and `server/core.ts`.

Context. D3: holding the facilitator link is the access control and the recovery path. Today the link is shown once, below the fold at 1280 by 720, and a reclaim from another browser adds a second player for the same person. Losing the link must no longer mean losing the retro.

Data shape, for `architect` to attack.

- Showing the link again needs no server change. The tab that holds the role keeps its token in `sessionStorage` (`src/app/identity.ts` lines 52 to 58), and `facilitatorHash` (`src/net/links.ts` line 23) builds the link from it. The command bar's More (T64) and setup's invite step (T63) show it with a copy button and plain advice on keeping it.
- Reclaim as the same player. `join` (`src/net/protocol.ts` lines 149 to 155) gains an optional `facToken`. When it derives this room's ID (`roomIdOfSync`, `server/core.ts` lines 100 to 102), the room admits the connection as the player who last claimed through the link, not as the player the new browser's token maps to (`playerIdOf`, lines 109 to 112). The room keeps that player's ID next to the record, for example `linkPlayer: PlayerId | null` in `RoomRecord` (`server/record.ts` lines 11 to 18), set on every accepted `claim`.
- The old session is told why. Its connection gets a new refusal, `reclaimed` (the `Refusal` union, `protocol.ts` lines 134 to 139, and `FINAL_REFUSALS`, line 243), and `statusCopy` in `src/app/App.tsx` lines 286 to 300 says the facilitator link was opened in another browser.
- The join screen: the facilitator link sits above Join at 1280 by 720, and Join stays disabled until a "saved it" tick is checked (`JoinScreen.tsx` lines 94 to 102 today put the link after the button).

Files. `src/net/protocol.ts`, `server/core.ts`, `server/record.ts`, `server/retro.ts` if admission needs a variant, `src/net/room.ts` (send `facToken` on join, as it sends `claim` today), `src/app/App.tsx`, `src/app/JoinScreen.tsx`, `src/app/join.css`, T64's More drawer, T63's invite step, T72's Node host if it needs no change (confirm with the contract suite), and their tests.

Out of scope. Accounts or any login. Automatic promotion when the facilitator drops (D3 rejects it).

Verify.

- `npm test`, `npm run typecheck`, the contract suite against both hosts. Server tests: a join with a valid `facToken` from a new player token resumes the link player, keeps the roster length, refuses the old connection with `reclaimed`, and survives a restart through the record; a join with a wrong `facToken` is an ordinary join; a record saved before this ticket loads with `linkPlayer` null.
- Verify, with the playbook's frame capture:

      node .claude/skills/verify/scripts/verify.mjs lifecycle
      node .claude/skills/verify/scripts/verify.mjs command-bar

  and a reclaim case (in `command-bar` or a new `reclaim` feature): open the facilitator link in a fresh browser context, join, and assert the roster has the same player count, the new page holds the controls, and the old page shows the reclaimed message. Screenshot the join screen at 1280 by 720 with the link above Join.

Traps.

- Map the reclaim to the player who last claimed through the link, not to `RetroState.facilitator`. After a handover (`facilitator/handover`) the role belongs to someone else, and a link holder must not take over that person's player.
- The new browser's own token still maps to a different `PlayerId`. Do not add that ID to the roster as well.
- Keep the token in the URL fragment only (D3: never in a server log or a Referer header). The copy button copies the fragment link; nothing sends the token in a query string.
