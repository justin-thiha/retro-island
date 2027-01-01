# Two players share one island

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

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

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs two-players`. It starts the stack and opens A and B in a browser each. A opens the app with an empty hash, which creates the room, and B opens the player link A's address bar then holds.
- **Record.** Every WebSocket frame each page sends and receives is captured with its arrival time.
- **Join.** A saves `a-join-screen.png`, then joins as `Ana` in coral; B joins as `Ben` in sky. The script waits for each `welcome` frame and reads A's player id from it.
- **Baseline.** It waits until each page has sent its first position, which it does only once its shaders have compiled, and draws steadily (no gap over 1.5 s for 4 s, or over 4 s for 8 s on SwiftShader). Then it waits until B knows A's position and saves `b-before.png`.
- **Walk.** It clicks A's canvas to take pointer lock and holds `KeyW` for 1000 ms, or longer if A has not sent 5 positions by then; A's page releases the key itself. B's page notes when it first draws A more than 5 cm from the start. That time minus A's keydown, both read in the pages, is `positionLatencyMs`.
- **After.** It waits until B draws A where A stopped, saves `a-after.png` and `b-after.png`, reads A's own position and checks A's name tag is visible in B clicks its centre in B and checks that B's canvas takes pointer lock.
- **Leave.** It closes context A and polls B until it has a `left` for A's id. That time minus the close is `leftLatencyMs`. It saves `b-after-left.png`.
- **Proof.** It asserts A sent at least 5 positions, offered a pose on every frame its page drew, sent one whenever the 100 ms throttle allowed, and never went 500 ms without a frame (4 s on SwiftShader); the room never went 500 ms plus A's longest frame gap without a snapshot, on the server's clock; the position latency is at most 500 ms plus two of each page's longest frame gap, B saw A walk more than 1.5 units, B draws A within 10 cm of where A says it is (dev only), the name tag is visible, the box under A's name tag in B holds at least 60 coral samples more while A is there than after A left (measured 129 to 200 against 4 to 6), A is no longer listed in `window.__characters()` after leaving (dev only), `left` arrived within 5 s, A sent at most 11 `pos` per second while walking, B received at most 11 snapshots per second, and neither page logged an error.
- **Rates.** `result.json` holds `rates`: `aOutgoingPos` and `bOutgoingPos` over the walk, `bSnapshotsReceived` over the walk plus 600 ms, `aPosGapsMs` between A's sends, and total frames sent per client.

Positions come from `window.__room.remotes()` in a dev build, which is what the canvas draws. Against `--url` they come from the newest `snapshot` frame B received, and `left` from the frames too; `result.json` names the source.

## Gotchas

- Frames set how often A can send: software GL draws 3 to 10 a second, so a fixed count per second would measure the renderer. The check reads the app's own log of every `sendPose` call (`window.__room.startPoseLog`) and asks of each frame whether it owed a send. An app that throttles too hard, skips poses or stops drawing fails on either backend.
- A and B must not share a browser. Pages in one browser share its GPU process, and B's shader compile queues behind every frame A draws: 34 s to B's first position under SwiftShader, against 5 s with a browser each.
- Both players spawn at the same point facing the same way, in first person, so before anyone walks B's eye is inside A's body; with the house-head, A's roof and chimney can still show. B never moves, so the coral count with A in view is taken against `b-after-left.png`, the same view once A has gone. It reads only the box under the name tag: the pink trees sway, and over the whole view they move the count by about 200 either way. B's own body is hidden in first person and its hands are orange; the coral count requires equal green and blue, which the hands lack. That A is no longer drawn after leaving is read from `window.__characters()` in dev builds.
- Remote positions are feet positions, as `window.__player.position()` reports them; the house-head's origin is at its feet.
- The client's 100 ms send throttle rounds up to the next frame. Expect 9 or 10 `pos` per second on Metal and 3 to 6 on SwiftShader.
- The position latency includes the deliberate 100 ms interpolation delay and up to one 100 ms server tick.
- Against a production URL the latency is measured on frame arrival, not on drawing, so it reads about 100 ms lower than a dev run.
