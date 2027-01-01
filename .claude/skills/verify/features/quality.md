# Quality tiers and automatic quality

Backend: either. On SwiftShader the page is slow before the check slows it, so the order of Auto's first steps, their toasts and the length of a step's frame are asserted on Metal only (`--gpu`).

Every device runs Auto, High, Low or Board only (T58, D17), chosen under Graphics on the join screen or in the board's settings and kept in local storage with the other settings. Auto starts as High and steps down once per slow spell (frames above 33 ms for 2 seconds, then a 3 second wait): a softer picture, no shadows, no smoke and one name-tag overlay in a room of more than 6, no ink, then an offer of Board only. It never steps back up, and a device that reached the last step loads as Low next time. Low is fixed: pixel ratio 1, no antialiasing, shadows, ink or smoke, one name-tag overlay and 30 frames a second. `?quality=low` or `?quality=board` on a link decides that load.

Every other feature runs on High: `launchBrowser` stores it before the page loads, because on SwiftShader Auto would drop shadows, smoke or ink in the middle of a check.

## Sub-features

- `low` `?quality=low` with 12 players draws under 130 calls and no ink, on a canvas without antialiasing, at 30 frames a second, with all 11 name tags in one overlay where High puts them.
- `motion` on Low, and again on High, a 1 second GSAP tween takes a second, holds while the page is hidden and carries on from there; a burst of both particle pools links no shader program, draws at most 2 more calls for the puffs (1 without ink) and 1 for the glows, and none once they die (T94).
- `board` `?quality=board` mounts no canvas; the board stays up through Escape and takes a mood; settings brings the island up, with the player where they stood, and takes it down, letting go of what they held, all on one welcome. Until the island comes up nothing 3D is fetched (its code, three, GSAP, the models) and no canvas asks for WebGL (T59).
- `blocked` when the island's code cannot be fetched, a notice says so and offers a reload or Board only, for this load only, the retro carries on, and once the network is back a reload brings the island up.
- `slow` a gather while the island is still downloading is not lost: the island comes up where the team was gathered.
- `stored` a choice made on the join screen survives a reload.
- `auto` a page held to 60 ms frames takes every step in order at least 5 seconds apart with a toast each, offers Board only, stays down once fast again, and loads as Low next time with a line saying so.

## How to get to it (user POV)

- On the join screen, pick Graphics. On the island, press Tab, open the gear and pick Graphics there.
- Open a room link with `?quality=low` before the `#`.

## Driving it with verify.mjs

Preconditions:

- No instance needed; the script launches its own. It joins eleven raw sockets on the room port, so it takes no `--url`.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs quality --gpu`.
- **Low.** It opens `?quality=low`, stands 11 players ahead of the camera, reads `window.__renderInfo()` for three seconds and saves `low-12-players.png`. It then picks High in settings, compares every tag's place on screen and saves `high-12-players.png`. On each tier it fills both pools through `window.__fx`, saves `low-particles.png` and `high-particles.png`, and times tweens through `window.__gsap`.
- **Board only.** It opens `?quality=board`, saves `board-only.png`, presses Escape, logs a mood, moves on and gathers, writes and reveals a card, saves `board-only-revealed.png`, checks the requests and the contexts asked for, picks Low and checks the island comes up at the new stop, walks, takes the ball with a raw frame, goes to Board only and back and compares the two positions, then picks Board only and reloads.
- **Blocked.** It opens `?quality=low` with the island's module refused, saves `island-failed.png`, takes Board only from the notice, logs a mood, lets the module through, picks Low again and reloads from the notice.
- **Slow.** It holds the island's module, saves `island-loading.png`, moves on and gathers, then lets it through.
- **Stored.** It saves `join-screen.png`, picks Low, joins and reloads.
- **Auto.** At device scale 2 with 12 players it fills both pools once, the first burst of a page that loaded with ink and shadows, then holds the main thread for 60 ms in every frame, records each step with the longest frame in the second after it, and saves `auto-toast.png` and `auto-offer.png`. It stops slowing the page, waits, declines the offer, reloads and saves `auto-next-load.png`. It then picks Auto, slows the page again, times the steps on a canvas that never linked its shadow programs at the start, and takes the offer.
- **Proof.** The bounds above, in `result.json` with every reading.

## Gotchas

- `window.__renderInfo()` reports the running choice as `tier`, Auto's `step` and the `recipe` in force. It is absent under Board only.
- A tween may be up to two frames out, and the check allows two of the longest frames it saw, because SwiftShader's take far longer than a display's.
- `window.__draws()` logs one display frame, and on Low every other one draws nothing, so the check asks again until it catches a drawn one.
- Antialiasing is fixed when the canvas is made, so switching from Low to High in settings keeps the canvas without it until a reload.
- Auto times real frames, so a loaded machine can make it step in a page left on Auto. Pin a tier for any other check.
