# Pick up, stack and throw players

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

Any player can lift another player onto their head with G, carry them, throw them with a left click or put them down with G. A carried player sits on the carrier's roof; lifting someone who already carries someone lifts the whole stack, and a falling player whose feet come down on the roof of a stack's top climbs on, so towers of players form. A player who was thrown, put down or wriggled free cannot climb back onto the player they left until they have landed. Throwing or putting down acts on the top of the stack on your head only. A carried player taps Space five times within two seconds to wriggle off, taking anyone above them along. The room server only authorises: it keeps the rider to mount table, refuses grabs of anyone typing, on the board, respawning, in flight, just landed or just released, and broadcasts each throw as one impulse that the thrown player's own client simulates (D11). Every client draws a rider straight above its base's feet as that client draws the base. The `throwPlayers` extra (T67), off in a fresh room, covers player grabs and climbs; switching it off sets every rider down. The facilitator's gather and a disconnect take stacks apart.

## Sub-features

- `typing` while B types in a field, B reports busy and A's G on B (aimed) sends a `grabPlayer` the server rejects with `player-unavailable`; B leaves the field and reports free.
- `grab-hint` (T120) with B aimed at, A reads "G: pick up Ben" (`a-grab-hint.png`), even while B types: only the server knows B is busy. It goes while A follows B, with B still in the sights, and comes back after. With a stack on A's head there is no pick-up line and no toy line in the corner list.
- `climb` C walks into B and jumps: on the way down its feet meet B's roof and every client's `window.__carry().riders` reads C on B; C's controller mode is `carried`.
- `tower` A aims at B and presses G: every client reads B on A and C on B, and on every screen B is drawn 1.25 m and C 2.5 m above A's feet (within 0.05 m). B and C show the `wriggle` controls hint line; A shows `throw-player` and `set-down`. `b-carried.png`, `a-tower-orbit.png` and `c-top-of-tower.png` show it.
- `follow` A walks; B and C each stay above A's feet as they draw A (within 0.05 m), and within 0.3 m of where A really is.
- `rider-hold` C, on top of the tower, holds a plane while A walks: on A's screen it stays within 0.1 m of C's hand, frame by frame. Read `riderHold.worst` in `result.json`.
- `throw` A turns to a look the script predicts lands dry and clicks: only C (the top) comes off, B stays on A, C's controller goes `flung` then `grounded`, C received exactly one `launch` for itself, and where C lands on its own screen matches A's and B's drawing of C within 0.5 m. `a-after-throw.png`.
- `wriggle` B taps Space five times: one `struggle` frame, nobody rides anybody, B lands, and A's immediate regrab of B is `player-unavailable` (the grace).
- `gather` A lifts B again; B clicks Gather everyone in the command bar: the stack comes apart before the teleport and B stands at the stop.
- `extra-on` every client starts with `extras.throwPlayers` false; B switches Throw players on in the command bar's Extras and every client sees it on.
- `kill-flag` A lifts B; B switches Throw players off in the command bar's Extras: nobody rides, A's raw `grabPlayer` gets `toys-off` and card grabbing stays on; B switches it back on.
- `disconnect` A lifts B and A's browser closes: B and C read nobody riding A, and B comes down on its own feet, or on C's roof when C stands right under the fall.
- `no-leaks` no `toys` frame carries an author key.

## How to get to it (user POV)

- Walk up to another player, look at them and press G. They ride on your head. Click to throw them along your look, or G to put them down in front of you.
- Carried, tap Space five times quickly to wriggle off.
- Jump onto someone's head to ride them; anyone can then lift the whole tower.
- Throw players is off in a fresh room. The facilitator turns it on in setup's Extras step or the command bar's Extras, and off again there; card grabbing has its own switch.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. There is no `--url` mode: `window.__carry`, `window.__player` and `window.__retro` exist only in a dev build.

- **Launch.** `node .claude/skills/verify/scripts/verify.mjs throw-players`. Three contexts at `?at=fire`: B creates the room and facilitates as `Ben` in sky, A joins as `Ana` in coral and C as `Cyd` in mint.
- **Extra on.** Every client's `window.__toys().extras.throwPlayers` must be false; B clicks `[data-extra="throwPlayers"]` in the bar's Extras panel and every client must see it true.
- **Follow.** A aims at B, B turns to look the same way, and A follows B from the board, then stops with Escape.
- **Busy.** B focuses a fixture text field; A walks within 1.6 to 3 m of B, looks at B's chest until `window.__carry().aimedPlayer` names B, presses G and reads the reject. B's field is removed.
- **Climb.** C steps onto B's spot (players pass through each other) in short W taps and presses Space.
- **Tower, follow, throw.** A aims at B and presses G; the script compares every screen's positions, takes the shots, holds W for 0.7 s, then predicts 24 throws with the controller's gravity from C's height and turns A to the farthest dry one before the click.
- **Wriggle, gather, kill flag, disconnect.** B taps Space; then, each after B is free to be lifted again and A lifts B, B clicks gather (C then walks off, out of A's aim), B toggles Throw players, and A's context closes.
- **Evidence.** `frames-a.json`, `frames-b.json`, `frames-c.json` (written even when a step fails), `result.json` and the screenshots above.

## Gotchas

- The server refuses a grab for 3 s after a release, and B's client reports busy until 3 s after its landing, so a set-down B is free about 3.5 s after the drop. The script waits for both (`liftBlock` in `verdicts.mjs`), never for a fixed pause, and a refused lift fails at once with the server's reply (#89).
- `window.__carry().drawn` holds the remote bodies' feet as this client draws them this frame, riders on their stacks. `window.__room.remotes()` is the raw snapshot sample, which for a rider lags its base by a tick.
- A sea landing is the T20 respawn through the controller's `flung` mode; it is covered by `src/world/player/controller.test.ts`, not driven here, because the fire stop is far from the shore.
- A click under pointer lock throws the top of your stack. Release the lock before clicking a command bar button while carrying someone.
