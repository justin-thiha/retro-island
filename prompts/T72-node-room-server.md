/poteto-mode Build ticket T72 (Portable Node room server) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. D19 settles the boundary: `server/core.ts` holds all room policy and both hosts are thin adapters over the same `partysocket` URL shape. Build the adapter against the shape below.
Branch: `t72-node-room` off `main`.
Read first: `CLAUDE.md`, `tickets.md` sections T72 and T73, `docs/open-decisions.md` D2, D8 and D19, then `server/index.ts` (the Cloudflare adapter, 97 lines), `server/core.ts` (`RoomCore`), `server/record.ts`, `server/roomkit.ts`, `scripts/dev-all.mjs`, and `.claude/skills/verify/SKILL.md` "Launch".

Context. D19: some teams cannot use Cloudflare, so the same room also runs under Node as a container image. The Worker keeps working unchanged. Nothing in the client changes in this ticket; T73 adds runtime room-host config. This ticket can start now; its PR merges after gate R1 holds.

Data shape. The Node adapter mirrors `RetroRoom` in `server/index.ts` lines 13 to 83 exactly, one room at a time:

```ts
interface NodeRoom {
  readonly core: RoomCore;                 // new RoomCore({ roomId, ttlMs })
  readonly sockets: Map<ConnId, WebSocket>;
  tick: NodeJS.Timeout | null;             // TICK_MS, only while core.occupied
  alarm: NodeJS.Timeout | null;            // re-armed from every save's alarmAt
}
type Store = { load(id: RoomId): Promise<string | null>; save(id: RoomId, record: string): Promise<void>; wipe(id: RoomId): Promise<void> };
```

- One `run(step)` per room, the twin of `server/index.ts` lines 54 to 82: apply `step.persist` first (save writes the record and re-arms the alarm at `alarmAt`; wipe deletes it and clears the alarm), then send each `Delivery`, closing where `close` is set, then start or stop the tick on `core.occupied`.
- Routes on one HTTP server, the shape `partysocket` builds (`node_modules/partysocket/dist/index.js` line 50): `/parties/retro-room/<roomId>`, with `PARTY` from `src/net/room.ts` line 37. A WebSocket upgrade there opens a connection; a `POST` there is `core.create`; `GET /health` answers 200. Anything else, or a room ID that fails `isRoomId`, answers 404 before any room is made (the Worker's `onBeforeConnect` and `onBeforeRequest`, `server/index.ts` lines 90 to 94). Requests from an `Origin` outside `ALLOWED_ORIGINS` are refused. Answer CORS for allowed origins, since the site's create `POST` is cross-origin.
- A room loads lazily on first use: `core.load(await store.load(id), Date.now())`, then `run`.
- Store: in memory by default; `ROOM_STORE=file:<dir>` writes one file per room holding the record string. `ROOM_TTL_MS` goes through `roomTtl` (`server/core.ts` lines 65 to 68).

Files. `server/node/` (for example `host.ts` for the adapter and stores, `main.ts` for the process entry), `server/contract.test.ts`, `Dockerfile.room`, `package.json` (`room:node`, explicit `ws` and `esbuild` dev or runtime dependencies; both are only transitive today), `scripts/dev-all.mjs` (a flag that starts the Node host in place of `wrangler dev`), and `.claude/skills/verify/scripts/verify.mjs` `launchStack` (lines 61 onward) so a feature can run against the Node host.

The contract suite. One list of cases (join, create, reveal, reconnect, TTL wipe, a hostile frame) driven over real WebSockets against each host started on a free port: the Node host in process, and the Worker under `wrangler dev` as `scripts/dev-all.mjs` starts it. If starting wrangler makes `npm test` too slow for the deploy workflow (`.github/workflows/worker.yml` runs `npm test` before every deploy), give the suite its own script, for example `npm run test:contract`, and say so in the PR.

The image. Bundle `server/node/main.ts` with esbuild into one file (the server imports `src/` modules without file extensions, which Node cannot run as TypeScript directly), and copy only that file and `node_modules/ws` into a slim Node 22 image. Measure the image with `docker image ls` and record its size.

Out of scope. The client's room host config and the embed entry (T73). Any change to `server/core.ts` policy. If the adapter needs something from the core, add the smallest accessor and say why.

Verify.

- `npm test`, `npm run typecheck`, the contract suite against both hosts, `docker build -f Dockerfile.room .`, and `curl` to `/health` on the running image.
- Against the Node host, with the flag you added (for example `ROOM_HOST_KIND=node`):

      ROOM_HOST_KIND=node node .claude/skills/verify/scripts/verify.mjs two-players
      ROOM_HOST_KIND=node node .claude/skills/verify/scripts/verify.mjs shared-retro
      ROOM_HOST_KIND=node node .claude/skills/verify/scripts/verify.mjs lifecycle

  and the same three without the flag, to show the Worker path still passes. The playbook's frame capture applies to the Node runs.

Traps.

- The Durable Object's output gate holds every frame until storage is durable (`server/index.ts` lines 49 to 53). Node has no output gate: await the file write before sending the step's frames, or a crash can send a view whose state was never saved.
- `lifecycle` restarts the stack and expects the room to survive (`.claude/skills/verify/features/lifecycle.md`). The in-memory store loses it by design (D19). Run `lifecycle` against the Node host with `ROOM_STORE=file:<dir>` on a directory that outlives the restart, and say that in the feature doc.
- Do not use the client's `_pk` query parameter as the `ConnId`. Mint a server-side ID per socket; `ConnId` never leaves the server (`server/core.ts` line 26).
- Keep the adapter free of policy. A check that belongs in both hosts goes in `server/core.ts`.
