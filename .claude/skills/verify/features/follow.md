# Follow the facilitator

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

Anyone but the facilitator can follow the facilitator (T86). Their camera trails the facilitator and their board shows what the facilitator's station opens. Their own body stays where it is, and nothing new goes on the wire.

## Sub-features

- `button` Follow sits on the facilitator's name tag while the pointer is free, and in the board header. The facilitator has neither.
- `first-person` the camera sits behind and above the facilitator, looking the way they face.
- `orbit` the camera orbits the facilitator's head at the player's own angle and zoom.
- `body` the follower's position does not change and their socket sends no pose from anywhere else.
- `clear` on every frame, the glides there and back included, the camera is at least 0.6 above the terrain and outside every rock.
- `board` the facilitator reaching an open station turns the follower's board to its panel, scrolled to the top; the crystal opens its picker. A closed station changes nothing. A half-written card survives the turn, and the board does not turn while its reader is typing.
- `stop` W, V, Escape (with the pointer free, on the board, or by ending pointer lock), the facilitator leaving, and the role changing hands. W with the pointer free only stops; under pointer lock it also walks.
- `no-world` with no 3D world the board still follows.

## How to get to it (user POV)

- Press Tab and then Follow the facilitator, or free the pointer with Esc and click Follow on the facilitator's name tag.
- Walk or press Esc to stop. Back to the island closes the board and keeps following; Esc on the board closes it and stops.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. There is no `--url` mode, because it reads dev hooks.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs follow`. A facilitates as `Ana` in coral, B joins as `Ben` in sky, and C as `Cyd` in mint in Board only (`?quality=board`).
- **First person.** B clicks A's tag (`b-tag-button.png`); A walks from the campfire to the signposts (`b-first-following.png`).
- **Board.** B turns the board to the crystal; A walks away and back, and B's board returns to the signposts panel (`b-board-signposts.png`). W stops it (`b-back.png`).
- **Orbit.** The same walk both ways in orbit, started from the board (`b-orbit-following.png`). W under pointer lock stops it and walks. Then Escape twice, and V.
- **No world.** A walks from the ridge to the crystal in the gather phase; C's board opens the picker (`c-no-world-crystal.png`). The first time A arrives C is typing, and keeps the field. B's draft card survives (`b-draft-kept.png`).
- **Gather.** With reduced motion on for B, A gathers everyone at the stacking ground and then, for the vote, at the ridge. B's camera stays clear of the ground, and C's board turns to the vote panel from the top (`c-no-world-vote.png`).
- **Ends.** A hands the role to B, then B's page closes; C stops following each time.

## Gotchas

- Reloading A counts as the facilitator leaving, so B and C have to follow again after it.
- Headless Chromium does not end pointer lock on a scripted Escape, so the script ends the lock itself, which is all the page sees of a real one.
