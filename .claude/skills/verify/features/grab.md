# Grab, carry, place and throw

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

Any player can pick up a revealed card's cube with G, carry it small in both hands, throw it with a left click, drop it home with G, or carry it into the crystal station and press G to put it on the crystal. The room server is the only authority: the first grab wins, a held or flying card cannot be grabbed, each player holds one card at most, and every client draws the server's landing. A dry landing lies on the ground for 4 seconds, grabbable, then goes home; a landing in the sea goes home at once. The facilitator can switch the `grab` extra off in the command bar's Extras panel (T67), which sends every carried card home and refuses grabs.

## Sub-features

- `grab` A aims at a tower cube and presses G: both clients' `window.__toys()` list the card `held` by A, B draws it at A's hand point (within 0.1 m of `window.__hold.handPoint` for A's body as B draws it), A in first person draws its own cube in its arms' cradle (within 0.05 m of `window.__hands().anchor`, between the two mittens, below the crosshair, with the hands' hold reading `cradle`), and neither draws it in its tower. `a-holding.png` shows the crosshair and screen centre clear.
- `grab-hint` (T120) aiming at the cube shows "G: pick up this card" above the crosshair, clear of the card's preview below it (`a-grab-hint.png`). Held, the corner list says "Click: throw" and "G: put down"; in the crystal's radius the G line says "put this card on the crystal" (`a-held-at-crystal.png`). Nothing is offered for the card on the crystal, or for any card with the extra off.
- `hold` A turns to B, who stands about 2 m off: B draws the card at A's hand point within 0.05 m, at its size in the hand. `b-close-a-holding.png` shows it between both mittens, below the face (compare `art/house-head/holds/card.png` by eye).
- `lock-click` releasing and retaking pointer lock while holding leaves the card held: the click that takes the lock never throws.
- `contested` B's raw grab of the card A holds, of a made-up id and of A's draft all get the same `toy-unavailable` rejection, and the card stays in A's hand.
- `dry-throw` A turns to a look whose predicted landing is dry and clear of the towers and clicks: both clients carry the same server landing (within 0.5 m), both draw the cube lying at it, then both draw it back in its tower slot.
- `crystal` A grabs another cube, walks into the crystal station still holding it and presses G: both views carry `crystal` set to that card, both worlds draw the projection with its text and the cube in the socket, and the card is no longer carried.
- `kill-flag` while A holds a card, B clicks `[data-extra="grab"]` in the bar's Extras panel: both clients' toys turn `extras.grab` false with nothing carried, the card is back in its tower, the button reads `data-on="false"`, A's G sends no grab, A's raw grab gets `toys-off` and A's raw `extras` frame gets `not-facilitator`. B switches it back on.
- `sea-throw` A grabs a cube, walks toward the nearest water and throws out to sea: both clients carry the same wet landing, and the card is back in its tower in both worlds once the flight ends. Skipped, and recorded as such, when no water lies within 140 m of the ridge.
- `no-leaks` the D5 scan from `reflections` over every received frame, plus every `toys` frame: no author key, no card text, and no toy id the viewer's latest view does not show revealed.
- `rates` `result.json` records, per client, toy frames received in total, per second and in the busiest second, against snapshot frames, for the D12 budget (12 players, 10 Hz).

## How to get to it (user POV)

- After the reveal, walk up to any card cube in a tower or at the monoliths and look at it. Press G to pick it up; your hands cradle it, and others see it small in both your hands.
- Left click (with the pointer already locked) throws it along your look. Press G again to drop it home, or stand at the crystal east of the ridge and press G to project it.
- The facilitator's command bar has the Grab and carry switch under More, Extras.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. There is no `--url` mode, because `window.__toys`, `window.__hold`, `window.__retro` and `window.__world` exist only in a dev build.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs grab`. Two browser contexts: B creates the room and facilitates as `Ben` in sky through the facilitator link with `?at=summit`; A joins as `Ana` in coral with `?at=ridge`. Every page records its WebSocket frames.
- **Setup.** Through `window.__retro.dispatch`, B advances to gather; each player adds two cards; B reveals, advances to cluster, puts all four cards in two themes and advances to vote, so the towers stand at the ridge, 16 m from the crystal.
- **Grab.** A takes pointer lock, walks up to the nearest tower cube with `approach`, waits for `window.__aim()` to name it and presses G; then the `grab` checks, `a-holding.png` and `b-sees-a-holding.png` (B's orbit view facing A), and `hold`. Then `lock-click` and `contested`.
- **Throw.** The script predicts landings for 24 looks with the shared arc math over `window.__ground` from `window.__hold.throwStart`, turns A to the dry one farthest from the towers and clicks; then `dry-throw` and `a-thrown.png`.
- **Crystal.** A aims at another tower cube, presses G, walks into the crystal's radius, presses G; then the `crystal` checks, steps sideways (backing off would put the ridge towers in the way) and shoots the projection (`a-crystal.png`), with no card preview on screen.
- **Kill flag.** A grabs a third cube; B clicks the bar's Grab and carry switch; then the `kill-flag` checks.
- **Sea.** A grabs a cube, walks toward the nearest water until within 8 m, steps closer until a throw predicts a wet landing, and throws; then `sea-throw` and `a-sea-throw.png`.
- **Evidence.** `frames-a.json`, `frames-b.json` (written even when a step fails), `result.json` with `rates` and the screenshots above.

## Gotchas

- Held and flying cubes are one mesh with no aim tag, so nobody can aim at a card in someone's hand; `contested` plays a hostile client with `window.__room.sendRaw` instead.
- The client never grabs optimistically. Every check waits for the toys frame, read through `window.__toys()`, rather than for the key press.
- SwiftShader under load can draw a frame every few seconds, so the throw is checked from the carried state and the `drawn` points, never by sampling the arc.
- A click while the pointer is locked always throws when holding. Release the lock (`document.exitPointerLock()`) before clicking a DOM button with a card in hand.
