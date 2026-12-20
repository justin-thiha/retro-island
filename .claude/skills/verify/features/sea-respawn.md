# Sea respawn

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

Nobody gets lost in the sea. Until the retro reaches the summit (the actions phase), when the player's feet are over water (ground more than half a unit below the sea plane), the screen fades to black over 0.4 s, the player moves to the nearest trail point, and the fade clears 0.55 s later. Input is ignored while this happens. From the actions phase on the sea is open instead (`open-sea.md`).

## Sub-features

- `wade` the player can wade a few units past the waterline before the fade starts.
- `fade` a full-screen black overlay fades in, holds, and fades out.
- `nearest-trail` the player lands exactly on the trail point nearest to where it entered the water.
- `input-ignored` keys held during the fade do not move the player.

## How to get to it (user POV)

- Open the app. From the default spawn the player looks inland, so the sea is behind them.
- Click the canvas to take pointer lock and hold S.

## Driving it with verify.mjs

Preconditions:

- No instance needed; the script launches its own.

- **Launch and doctor.** Run `node .claude/skills/verify/scripts/verify.mjs sea-respawn`.
- **Walk out.** It focuses the canvas, saves `before.png`, holds `KeyS` and polls `window.__player.mode()` every animation frame until it reads `respawning`, then releases S and records the entry position and whether `__ground.isWater` is true there.
- **Mid-fade.** It waits until the `[data-fade]` overlay opacity reaches 0.99 (the 0.15 s full-black hold) and saves `mid-fade.png`, which should be almost entirely black.
- **Landed.** It waits for `grounded`, saves `after.png` and reads the position, its distance to the nearest of `__ground.trail`, whether that spot is water, and the overlay opacity.
- **Proof.** It asserts the entry point was water, at least 60 percent of `mid-fade.png` is near black, the player landed on dry land within 0.5 of a trail point, the overlay is back to 0, and `after.png` shows sky, ground and the player's hands, looking inland from the first trail stones by the campfire.

## Gotchas

- Holding S after the fade would walk straight back into the sea, so the script releases it as soon as the mode changes.
- The polling uses `raf`; a slower poll can miss the 0.4 s fade-out on a fast machine, and a screenshot taken during the ramp (opacity 0.7, say) is only partly dark.
- Shallow inland ponds also count as water, so walking into one respawns on the trail as well.
