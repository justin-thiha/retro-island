/poteto-mode Build ticket T07 (Facilitator dock and secret link) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t07-facilitator` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T07, `docs/open-decisions.md` D3 and D5, then `server/` and `src/board/`.

Context. T06 made the first joiner facilitator as a stopgap. This ticket replaces that with the secret link and builds the dock every later phase panel adds its controls to.

Shape.

- Creating a room returns two links: the player link `/#/r/<roomId>` and the facilitator link `/#/r/<roomId>/f/<facToken>`. The token is 16 random bytes and lives in the URL fragment, so it never reaches a server log or a Referer header. The server stores only its SHA-256 hash.
- Opening the facilitator link sends `claim { facToken }` after join. A correct token makes that player facilitator. Nobody is promoted automatically when the facilitator drops.
- Handover is a dock action that names another present player; the new facilitator gets no token, so the link stays the recovery path.
- The dock is a component that renders only when the view says `you.isFacilitator`. Its sections are a registry keyed by phase so T10 to T15 add their controls without editing the dock itself. This ticket adds: advance and step back, timer set, extend and pause, reveal (labelled with the number of pending cards, warning that reveal cannot be undone, and offering `force` only when the batch is below the minimum), gather, remove player, handover, close room.
- Gather sends every client a `teleport { x, z }` to the current stop.
- Remove player disconnects them and marks the `PlayerId` removed in state. T08 binds identity to a player token, so after T08 a removed player cannot rejoin from the same browser; until then, removal only disconnects.
- Room creation shows the facilitator link once with a copy button and a warning to keep it private.

Out of scope. Phase-specific dock sections (T10 to T15), persistence of the token across restarts (T08).

Verify. Live with three contexts: a player without the token sends each dock event over the socket by hand and every one is rejected. The facilitator hands over to B; B advances the phase. A reopens the facilitator link and reclaims the role. Gather moves both other players. Removing C disconnects C and drops C from every view. Save screenshots of the dock and the rejection log.
