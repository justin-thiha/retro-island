# Two players share one island

Backend: gpu. Under SwiftShader A's page offers too few, too uneven frames for the 5 positions the one-second walk requires: the app sends at most one position per 100 ms, and only on a frame. The check logs every sendPose call A makes during the walk on the app's own clock (`window.__room.startPoseLog`), keeps the calls between A's own KeyW keydown and keyup on that clock, counts the sends among them, checks page errors first, and only then says whether every unsent pose was held back by the throttle alone. At a machine load of 3.7, A offered 8 poses 61/186/62/185/61/190/63 ms apart; the throttle held back the 4 that came about 62 ms after a send and A sent the other 4. It fails the same way on unchanged main (37e1a64) and passes on Metal. Explained failure: `the frames, not the app, set the count`, so a run where the app held back a pose for any other reason is a `fail`.

Two people open the same room link, each picks a name and a colour on the join screen, and each sees the other as their colour's house-head with a name tag above it. When one walks, the other sees the character move within half a second. When one closes the tab, the character disappears for the other within a few seconds.

## Sub-features

- `join-screen` a name field and 16 colour swatches, each a radio with the colour's name as its accessible name, usable by keyboard.
- `room-link` opening the app without a room creates one on the room server and puts its 128-bit ID in the hash, `/#/r/<roomId>`, and the join screen shows the link to share.
- `remote-walk` the server batches positions into snapshots at up to 10 Hz; the other client draws them 100 ms in the past, interpolated.
- `name-tag` each remote character carries an HTML name tag. A click on it reaches the canvas, so it captures the mouse like a click anywhere else.
- `leave` a closed tab sends `left` to everyone still in the room.
- `rate-limit` each client sends at most 10 `pos` per second and the server drops anything faster.

## How to get to it (user POV)

- Open the app in one browser. The URL gains `#/r/<roomId>`.
- Copy that URL into a second browser or profile.
- In each, type a name, pick a colour and press Join.
- Click the canvas in one, walk with WASD and watch the other.

## Driving it with verify.mjs

Preconditions:

- No instance needed for the local run; the script launches `dev:all`.
- For a deployed site, pass `--url <page-url>`. The room host is the one baked into that build.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs two-players`. It starts the stack and opens two browser contexts, A and B. A opens the app with an empty hash, which creates the room, and B opens the player link A's address bar then holds.
- **Record.** Every WebSocket frame each page sends and receives is captured with its arrival time.
- **Join.** A saves `a-join-screen.png`, then joins as `Ana` in coral; B joins as `Ben` in sky. The script waits for each `welcome` frame and reads A's player id from it.
- **Baseline.** It waits until B knows A's position and saves `b-before.png`.
- **Walk.** It clicks A's canvas to take pointer lock and holds `KeyW` for 1000 ms, polling B every 15 ms until A's position as B sees it moved more than 5 cm. That time minus the key press is `positionLatencyMs`.
- **After.** It saves `a-after.png` and `b-after.png`, reads A's own position and checks A's name tag is visible in B clicks its centre in B and checks that B's canvas takes pointer lock.
- **Leave.** It closes context A and polls B until it has a `left` for A's id. That time minus the close is `leftLatencyMs`. It saves `b-after-left.png`.
- **Proof.** It asserts the position latency is at most 500 ms, B saw A walk more than 1.5 units, B draws A within 10 cm of where A says it is (dev only), the name tag is visible, B's view holds at least 100 coral samples more while A is there than in the same view after A left (`b-after-left.png`; measured 194 and 271 with the house-head at about 11 m), A is no longer listed in `window.__characters()` after leaving (dev only), `left` arrived within 5 s, A sent at least 5 and at most 11 `pos` per second while walking, B received at most 11 snapshots per second, and neither page logged an error.
- **Rates.** `result.json` holds `rates`: `aOutgoingPos` and `bOutgoingPos` over the 1 s walk, `bSnapshotsReceived` over the walk plus 600 ms, `aPosGapsMs` between A's sends, and total frames sent per client.

Positions come from `window.__room.remotes()` in a dev build, which is what the canvas draws. Against `--url` they come from the newest `snapshot` frame B received, and `left` from the frames too; `result.json` names the source.

## Gotchas

- Both players spawn at the same point facing the same way, in first person, so before anyone walks B's eye is inside A's body; with the house-head, A's roof and chimney can still show. B never moves, so the coral count with A in view is taken against `b-after-left.png`, the same view once A has gone, which also cancels the improve monolith's red edges that blend toward sky as coral. B's own body is hidden in first person and its hands are orange; the coral count requires equal green and blue, which the hands lack. That A is no longer drawn after leaving is read from `window.__characters()` in dev builds.
- Remote positions are feet positions, as `window.__player.position()` reports them; the house-head's origin is at its feet.
- Headless Chromium renders in software, so frames land 20 to 60 ms apart and the client's 100 ms send throttle rounds up to the next frame. Expect about 8 `pos` per second, not 10.
- The position latency includes the deliberate 100 ms interpolation delay and up to one 100 ms server tick.
- Against a production URL the latency is measured on frame arrival, not on drawing, so it reads about 100 ms lower than a dev run.
