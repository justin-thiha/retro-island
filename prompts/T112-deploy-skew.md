/poteto-mode Build ticket T112 (Recover from deploy skew) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. The contract change is one optional join field and one refusal reason, both additive, and the shape below was settled with the maintainer.
Branch: `t87-deploy-skew` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T112 and the Release 2 gates table, `docs/build-log/T08.tsv` (the open row) and `docs/build-log/T36.tsv` line 25, then the code below.

Context. Nothing on the wire carries a version. The server drops a join it cannot parse without replying (`server/core.ts`, `receive`), and the client drops a frame it cannot parse (`src/net/room.ts`, the message listener). The client sets status `open` when the socket opens, before any welcome, and `App.tsx` renders nothing until a spawn arrives, so a page that is out of step with the server sits on a blank screen. T112 makes both deploy orders safe and gives every out-of-step page something to do.

Gate R1 does not hold, so T112 may be built and its PR opened, but it waits to merge until T74 and T55 are done.

Data shape.

- Protocol (`src/net/protocol.ts`): `PROTOCOL = 2` and `MIN_PROTOCOL = PROTOCOL - 1`. The `join` ClientMessage gains `protocol: number`. `parseClientMessage` reads a missing field as 1 (every page deployed before T112), accepts a positive integer, and refuses anything else as a malformed join. The client always sends `PROTOCOL`.
- Refusal: add `{ reason: 'outdated' }` to `Refusal` and to `FINAL_REFUSALS`. On the client side, a `refused` frame whose reason is a string the client does not know parses to a client-only `{ reason: 'unrecognised' }`, never null, so the next reason a server adds is still final on an old page. Keep that variant out of anything the server can send.
- Server (`server/core.ts`, `receive`): a join below `MIN_PROTOCOL` is refused with `outdated` before any other check, including `room-closed`. A join above `PROTOCOL` is admitted: that is a newer page talking to an older server, and the change is additive. Both hosts share `RoomCore`; add the cases to `server/contract.test.ts` so the Worker and the Node host both prove them.
- Client status (`src/net/room.ts`): model the connection as one status, not flags. `RoomStatus` becomes `connecting | joining | open | stalled | closed | refused`: `joining` from socket open until the first welcome, `open` after it, `stalled` when 8 seconds pass in `joining` with no welcome. On `stalled` the client reconnects (partysocket backoff) and stays `stalled` across reconnects until a welcome arrives. `refused` stays final and stops reconnecting, as today. Check every reader of `status` still means what it meant.
- UI (`src/app/App.tsx`): `outdated` and `unrecognised` keep the stored identity, like `removed`, so a reload restores the same character. Both show one blocking overlay over the island and the board, marked `[data-reload-overlay]`, with a `[data-reload]` button that reloads the page. Copy: `A new version of Retro Island is out.` for `outdated`, `Reload to rejoin.` for `unrecognised`. `stalled` shows `Waiting for the room server...` in the existing room status badge, before and after a spawn. No long dashes in copy.

Files. `src/net/protocol.ts`, `src/net/room.ts`, `server/core.ts`, `src/app/App.tsx` and its stylesheet, tests beside them (`src/net/protocol.test.ts`, `server/core.test.ts`, `server/contract.test.ts`), and the verify feature below.

Out of scope. The deploy-order docs (T75); T112 makes either order safe, so T75 can drop "room server before the site" as a requirement. A server that tells the client its version. Pages deployed before T112 cannot read `outdated`; they are inside the window until protocol 3.

Verify.

1. `npm test`, `npm run typecheck` and `npm run build`. Protocol tests: a join with no protocol parses as 1, a join with 2 parses, a join with `"x"`, 0 or 1.5 does not; a `refused` frame with an unknown reason parses as `unrecognised`. Core and contract tests: protocol 0 gets `refused` `outdated` and no welcome, even for a closed room; no protocol and protocol 2 and 3 get a welcome.
2. Add a `deploy-skew` feature (`.claude/skills/verify/features/deploy-skew.md`, a `deploySkew` function in `.claude/skills/verify/scripts/verify.mjs`, a row in `features/README.md`). Use Playwright's `page.routeWebSocket` to rewrite or drop frames:
   - `outdated`: rewrite the page's join to protocol 0. The page shows `[data-reload-overlay]` with the outdated copy, and opens no second socket in the next 10 seconds. Drop the rewrite and press `[data-reload]`: the page joins as the same player ID.
   - `unrecognised`: answer the page's join with `{"type":"refused","reason":"from-the-future"}`. Overlay with `Reload to rejoin.`, no second socket.
   - `stalled`: swallow the page's join. Within 10 seconds the badge reads `Waiting for the room server...`. Let joins through again: the page gets a welcome and the island renders.
   - `old-page`: a raw node WebSocket joins with no protocol field and gets a welcome.
   - `mid-retro`: a joined page whose socket drops and whose rejoin is rewritten to protocol 0 shows the overlay over the island.
3. Run `node .claude/skills/verify/scripts/verify.mjs deploy-skew`, `lifecycle` and `two-players`. The room server's output changes, so the playbook's frame capture applies: `lifecycle` carries the no-leaks assertions; record its evidence path.

Traps.

- Do not compare protocol numbers on the client. The client cannot know what an older server accepts; the welcome timeout covers a server that ignores the join.
- Do not put the 8 second timer on socket `open` alone and forget reconnects: each new socket restarts `joining`, but `stalled` must not flicker back to a blank screen between attempts.
- Do not forget the identity on `outdated`. A reload must come back as the same character, not a new player in a new colour.
- `refused` already closes the socket and stops partysocket reconnecting. Keep that the only path that makes a refusal final.
