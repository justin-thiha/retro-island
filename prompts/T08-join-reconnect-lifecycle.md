/poteto-mode Build ticket T08 (Join, reconnect and room lifecycle) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: yes. Identity and persistence decide how every later failure recovers.
Branch: `t08-lifecycle` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T08, `docs/open-decisions.md` D1 (with its D2 amendment), D3, D12, then `server/`.

Context. Tuesday's hour must survive a laptop sleeping, a refresh, a Durable Object eviction, and a deploy someone forgot to freeze. It must also leave nothing behind a day later.

Shape.

- Player identity: on first visit to a room the client creates a 16-byte player token and stores it in local storage under the room ID. `join` carries it. The server maps a hash of the token to a stable `PlayerId`. A second connection with the same token replaces the first rather than adding a player.
- Colour is unique per room; a taken colour is rejected at join with the free colours listed.
- Cap: a seventeenth player is refused with a clear message.
- Persistence: after every accepted event the room writes `RetroState`, the facilitator token hash, the player-token map and the removed-token list to Durable Object storage as one value. On start, the room loads it. Operations are idempotent: replaying the same write converges.
- Lifecycle: room creation records `createdAt` and sets an alarm for `createdAt + 24h`. The alarm, or the facilitator's `room/close`, calls `deleteAll()` on storage and disconnects everyone with a "room closed" message. A closed room ID cannot be reopened.
- Late join and reconnect receive the current view at once and spawn at the current stop.
- A `ROOM_TTL_MS` binding defaults to 24 hours so tests can shorten it.

Out of scope. Any UI beyond the join errors and the closed-room screen.

Verify.

1. Live: refresh a player mid-`gather`; the same character returns with their cards and pebbles, and the player count does not change.
2. Add cards, stop and restart `wrangler dev` with the same `--persist-to` directory, reconnect: state is intact. This stands in for an eviction or a deploy.
3. With `ROOM_TTL_MS` at 60 seconds locally, confirm the room is gone after the alarm and storage is empty.
4. Close a room from the dock; every client sees the closed screen and the link no longer works.
5. Attempt a 17th join and a duplicate colour.
