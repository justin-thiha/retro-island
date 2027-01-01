# Throwables: the beach ball and the paper planes

Backend: either. SwiftShader can miss the flight's screenshots (see Gotchas).

A beach ball rests beside the current phase's stop, and a crate by the campfire holds sixteen paper planes, one per seat in the room. Any player can pick either up with G, carry it, throw it with a left click or drop it home with G, on the same carry table as cards (`grab.md`). The crate hands out its first free plane whichever one is aimed at. The ball lies where it lands until someone grabs it again or the retro moves to another stop; a plane lies for 4 seconds and goes back to the crate; a landing in the sea sends either home at once. The `throwables` extra switches both, apart from cards.

## Sub-features

- `home` both clients draw one ball and sixteen planes at home, in the same places, with no material shared between kinds of mesh (`mixed` 0).
- `held-plane` A aims at the crate (`window.__aim()` reads `plane crate`) and presses G: both clients draw `p0` in A's hand (B within 0.1 m of where A's body holds it), and A's first-person hands read `cradle`.
- `grab-hint` (T120) aiming at the crate shows "G: pick up a paper plane" just above the crosshair, and at the ball "G: pick up the beach ball" beside the unchanged "Press E: Set the context". The line covers no other prompt, for A or for the facilitator with the command bar up (`a-ball-at-home.png`, `b-grab-hint.png`). It goes while B holds the ball, without pointer lock and while A follows B, and comes back after each.
- `held-hint` (T120) with a plane or the ball held, the corner list says "Click: throw" and "G: put down", and no pick-up line shows.
- `hold` A turns to B, who stands about 2 m off, with a plane and later with the ball: B draws it within 0.05 m of `window.__hold.handPoint`, at its size in the hand. `b-close-a-holding-plane.png` shows the plane pinched by its keel in the right hand, nose up; `b-close-a-holding-ball.png` the ball in both hands, below the face (compare `art/house-head/holds/` by eye).
- `throw` A throws the plane: both clients hold the same throw and landing, every point either draws is within 0.05 m of that arc, both draw it lying at the landing, then back in its slot.
- `draws` sixteen planes make as many draw calls as the one ball, and with several planes thrown and one held, the ball, planes and crate make no more draw calls than with everything at home.
- `sea-throw` A throws the ball into the sea: both clients carry the same wet landing, then draw the ball back at its stop.
- `switch` with a plane and the ball held, `throwables` off clears both from both worlds (no draws at all), G sends nothing, and a raw grab of either gets `toys-off`. Switched back on, everything is home.
- `next-stop` a ball left lying at one stop is drawn at rest by the next one in both worlds once the phase advances.
- `no-leaks` no toys frame carries an author key, a player's name, or any key beyond the known ones, and every plane and ball id is a known one.

## How to get to it (user POV)

- Walk to the crate beside the campfire, look at it and press G to fold a plane. Click to throw it.
- Look at the beach ball beside the current stop and press G. Click to throw it, or press G again to send it home.
- The facilitator's command bar has the Throwables switch under More, Extras.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. There is no `--url` mode, because it reads `window.__toys` and `window.__hold`.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs throwables --gpu`. B creates the room and facilitates as `Ben` in sky; A joins as `Ana` in coral. Both arrive at the campfire.
- **Plane.** A shoots the campfire (`a-campfire.png`). B stands off to A's side. A walks up to the crate and presses G (`a-holding-plane.png`, `b-sees-a-holding-plane.png`), turns to a look predicted to land dry across B's view, and clicks. Both pages record every drawn frame of the flight. B shoots it (`b-plane-in-flight.png`, `b-plane-landed.png`).
- **Several.** A's own socket grabs and lobs six planes in a burst and holds a seventh, while `window.__drawsOf` counts (`a-several-planes.png`).
- **Ball.** A aims at the ball; B takes it and drops it by raw frames, then A lets go of the mouse, follows B from the board and stops with Escape, with the pick-up line read at each step. A grabs the ball (`a-ball-at-home.png`, `a-holding-ball.png`, `b-sees-a-holding-ball.png`), walks to the shore and throws it out (`a-ball-over-the-sea.png`). B shoots it back at its stop (`b-ball-back-home.png`).
- **Switch.** A holds a plane, B grabs the ball by a raw frame and switches the extra off in the bar (`a-throwables-off.png`), then on.
- **Look.** A reloads with `?study=throwables`, the framing of `art/island/throwables.png`, for `look-throwables.png`.
- **Evidence.** `frames-a.json`, `frames-b.json` (written even when a step fails), `result.json` and the screenshots above.

## Gotchas

- The server sends no frame when a landed plane goes home, so `carried` can still list it. Read `drawn`, which says `home`.
- `flightShot` in `result.json` is null when no screenshot caught the plane in B's view, which a slow renderer can do. The flight itself is checked from the recorded points, not from the shot.
- The draw count needs at least four planes flying or lying before it and two after. `draws.inAir` says how many were still flying: all six on a GPU, perhaps none on a slow renderer.
