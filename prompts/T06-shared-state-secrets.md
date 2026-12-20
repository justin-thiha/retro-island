/poteto-mode Build ticket T06 (Shared retro state with server-held secrets) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: yes. This sets how every retro event crosses the wire and where secrets stop.
Branch: `t06-shared-state` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T06, `docs/open-decisions.md` D2 and D5, then `src/retro/` (T02) and `server/` plus `src/net/` (T05).

Context. After this ticket the room server is the only authority on retro state. The browser never computes what other people may see; it renders the view it is sent.

Shape.

- Wire additions in `src/net/protocol.ts`: client `event { id, event: RetroEvent }`, server `ack { id }`, server `reject { id, reason }`, server `view { version, view: PlayerView }`.
- `id` is a client-generated UUID. The server remembers the last 200 event IDs per player and acks a repeat without applying it again, so a retry after a dropped ack is harmless.
- The Durable Object holds `RetroState`, applies `reduce(state, event, actor, { now: Date.now(), ids, random: Math.random })`, and after each accepted event sends every connection its own `project(state, viewer)` with a version number. Events are applied one at a time in arrival order; that ordering is the conflict rule.
- Positions keep their own messages from T05. Retro messages never batch with them.
- The client store from T04 swaps `LocalRoom` for a `RemoteRoom` adapter with the same interface. Optimistic UI is out: the client waits for the next `view`.
- Until T07, the first player to join becomes facilitator. T07 replaces that with the secret link.

Explain the number. Log the size of one projected view with 12 players and 60 cards, and the bytes per accepted event across 12 connections.

Out of scope. Reconnect identity and persistence (T08), the dock UI (T07), phase panels.

Verify.

1. Unit: the server module accepts, rejects and deduplicates events against an in-memory room.
2. Live, three browser contexts in one room on `npm run dev:all`: A, B and C each add cards in `gather`. Capture every WebSocket frame each receives. Before reveal, assert no frame to B or C holds A's card text or any card object, only counts. Reveal as facilitator, then assert the text appears, no card entry contains a player ID, and the revealed IDs differ from the IDs A saw for its own cards. Save the frame dumps as evidence.
3. B and C each cast three votes at the same instant; assert all views agree and nobody holds four.
4. An out-of-phase event returns `reject` with a reason.

Traps. Do not send `RetroState` itself to anyone, including the facilitator. Do not let `partyserver`'s broadcast helper send one payload to all; each connection gets its own projection.
