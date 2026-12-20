/poteto-mode Build ticket T05 (Two browsers share one island) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: yes. The wire protocol and room server shape are a cross-boundary contract.
Branch: `t05-shared-island` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T05 and the G1 gate, `docs/open-decisions.md` D1, D2, D3, D12.

I authorise for this run only: creating the production Cloudflare Worker, deploying it once by hand, adding a GitHub Actions workflow that deploys it on every push to `main` (I will add the `CLOUDFLARE_API_TOKEN` secret when you ask), and setting `VITE_ROOM_HOST` in Vercel. Pause before anything else irreversible.

Context. This is the tracer bullet for G1 (Thursday night). Positions only. No retro state yet; that is T06.

Shape.

- `server/` is a Cloudflare Worker using `partyserver`. One Durable Object class `RetroRoom`, one instance per room ID. Free plan requires the SQLite backend, so the migration uses `new_sqlite_classes`.
- `src/net/room.ts` wraps `partysocket` and exposes a typed client. `src/net/protocol.ts` defines the wire messages as a discriminated union shared by both sides.
- Messages: client `join { name, colour }`, client `pos { x, y, z, ry, moving }`, server `welcome { you, players }`, server `snapshot { t, players: [{ id, x, y, z, ry, moving }] }`, server `left { id }`.
- The server keeps the latest position per connection and broadcasts one `snapshot` every 100 ms only when something changed. It drops a client's `pos` messages that arrive faster than 10 Hz. Clients render remote players 100 ms in the past and interpolate between snapshots.
- Room IDs are 16 random bytes as base64url. The page URL is `/#/r/<roomId>`, so the ID stays out of Vercel's logs and Referer headers. It does reach our own Worker in the WebSocket path, which is fine.
- The join screen asks for a name and a colour from a pastel palette of 16. Remote players render as capsules in their colour with a name tag.
- The client reads the server host from `VITE_ROOM_HOST`.
- Local stack: `npm run dev:all` starts Vite and `wrangler dev` (local Durable Objects, `--persist-to .wrangler/state`) together, with ports derived from a hash of the working directory so parallel worktrees never collide, and prints both URLs. Every later ticket verifies against this.
- Deploys: `.github/workflows/worker.yml` runs `wrangler deploy` on push to `main`. Merging is deploying; the D2 deploy freeze on Tuesday means no merges.

Out of scope. Retro state, reconnect identity, the room cap, persistence (T06, T08).

Verify.

1. Unit: protocol round-trips, and the server's rate clamp drops a burst.
2. Live, first against `npm run dev:all`, then against the production Worker and the Vercel preview: the verify skill opens two browser contexts in one room, walks one, and asserts the other sees its position change within 500 ms. Close one context and assert the other sees `left` within 5 seconds. Save screenshots.
3. Record the outgoing message rate per client and the snapshot rate in the log, and compare them with D2's billing estimate.
4. Then stop and ask me to open the preview link on a work laptop on the corporate network. Record my answer as the G1 WebSocket check. If it fails, report it as the most important finding of the run.

Traps. `wrangler dev` and the deployed Worker differ in hibernation behaviour; this ticket does not use hibernation, because positions keep the room active. Do not put the room ID in a query string.
