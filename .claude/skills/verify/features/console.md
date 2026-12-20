# Facilitator console

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

A facilitator with a second screen opens the console from the command bar (T78). It is a full page in a second tab with the agenda and its planned times, the run sheet, the room and its tools, and a feed of room totals, joins and leaves. It reaches the room through the island tab: the island posts the facilitator's own view on a `BroadcastChannel` named for the room and sends the console's requests through its own socket. The console never joins and opens no socket or canvas. While it is open the island's command bar collapses to its pill; closing the console, or the console tab dying, brings the bar back.

## Sub-features

- `open` More, then Open console, opens a tab at `#/r/<roomId>/console` titled `Retro console`, with no canvas, and the bar becomes `[data-command-bar="pill"]` reading "Console open in another tab".
- `second-console` a second console tab of the same room shows `[data-console="blocked"]` reading "A console is already open"; closing it leaves the first console driving and the bar a pill.
- `window-name` the console tab's `window.name` is `retro-console-` and an 8-digit hash, never the room id.
- `expand` the pill's Expand brings the bar back while the console stays open.
- `same-sheet` at every step the console and the expanded bar show the same phase, the same primary (`data-primary-type`, or the done label) and the same readiness (`data-ready`, or Finish's state).
- `drive-phase` from the console: Close mood check, Next to review, Next to gather; then a full Gather (three cards from two players reach the stepped count, Reveal cards reveals without asking, Next moves to cluster) with the island tab open.
- `agenda` six rows with planned start times, and once the trail has started a line reading "Running N min over", "Running N min under" or "On time", each with "Started hh:mm".
- `room-totals` every feed line is a join, a leave, a moods total or a cards total; no card text shows before the reveal; every relayed frame is the facilitator's own view for this room, with no author field, no player id in a card, no card text before the reveal and no per-person mood.
- `close` closing the console tab (with its goodbye) expands the bar; opening it again collapses it.
- `no-goodbye` a console tab that closes without its goodbye releases its Web Lock and the bar comes back.

## How to get to it (user POV)

- Create a room, open the facilitator link and join. Open More on the command bar and click Open console. Drag that tab to a second screen.
- The console says it is waiting while no island tab in this browser hosts it as the facilitator.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. No `--url` mode: the harness reads `window.__retro`, a dev hook.

- **Launch.** `node .claude/skills/verify/scripts/verify.mjs console`. Three browser contexts at 1280x720: A (`Ana`, the facilitator), B (`Ben`) and C (`Cyd`). A's context records every `BroadcastChannel` message each of its pages receives (`window.__relayFrames`), installed before the first script.
- **Open.** A joins through the facilitator link, waits for steady frames, clicks `[data-command="openConsole"]` in the drawer and takes the popup. The console must show `[data-console="live"]`, sit at a `/console` hash, be titled `Retro console`, draw no canvas and open no WebSocket beyond the dev server's own hot-reload socket on the page's host and port (its page's `websocket` event, asserted at the end); A's bar must be the pill. A second tab at the console URL must show the blocked state; it closes, and A's bar must still be the pill and the first console still live. Screenshots `console-context.png`, `island-pill-context.png`. A clicks Expand.
- **Context and review.** B and C log moods. The console's primary closes the mood check, then Next twice reaches gather. Each step compares the console with A's bar.
- **Gather.** B adds two cards and C one; the harness waits for A's stepped pending count of three (up to 35 s) and for a cards line in the feed, then checks no card text is in the console's DOM. Screenshots `console-gather-in-progress.png`, `island-gather-in-progress.png`. The console's Reveal cards reveals without a confirm (`console-gather-ready.png`) and its Next moves to cluster.
- **Agenda.** Six rows with `hh:mm` starts and the status line, whose `data-agenda-status` must agree with its words.
- **Room totals.** C closes its tab; a leave line must appear. Every feed line must match a join, leave, moods or cards pattern. The relayed frames are written to `relay-frames.json` and checked.
- **Close and crash.** The console closes: A's bar comes back. Open console again: the pill returns (`island-pill-cluster.png`, `console-cluster.png`). The console's goodbye message is dropped in the page and the tab closes, so only its lock tells the island: A's bar must come back within 10 s (`crashToBarMs` in `result.json`).
- **Evidence.** `result.json` (steps compared, console sockets (none), window name, the second console's heading, feed lines, agenda, relay frame counts, load average before and after), `relay-frames.json`, `errors.json`, the screenshots above, and `console-last.png` with `console-last.json` (the console's text, its relay frames, its lock state and A's) when a run stops partway.

## Gotchas

- Both tabs must share a browser context: the relay and the Web Locks are per storage partition, so a console in another context waits for ever.
- Web Locks need a secure context. `127.0.0.1` counts; a plain-HTTP LAN address does not, and there the bar offers no Open console.
- The facilitator's island runs under StrictMode in dev, so its host mounts twice; the lock it takes on the first mount must be given back (see the T78 log).
- Pending counts step every 30 seconds, so the gather step waits for the step, not for the card.
- A tab opened by the island shares its renderer, so `Page.crash` on the console crashes the island too. Drop the goodbye instead to test the lock path.
- There is no `--gpu` run on this machine; the console draws no WebGL, but the island tab beside it does, on software GL.
