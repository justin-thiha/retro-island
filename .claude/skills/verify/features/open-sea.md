# Open sea and horizon islands

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

Five low-poly islands sit on the horizon, always visible from the main island (places and sizes in `art/island/look.json` `horizonIslands`). Until the retro reaches the summit the sea behaves as `sea-respawn` describes. From the actions phase on (and in done) the rule from `src/retro/sea.ts` opens the sea: nobody is sent back from the water, deep water floats the body chest deep at the swimming level (feet at y = -1.2), a swimmer moves at 65 percent speed and cannot jump, and the horizon islands can be reached and walked on. Past 330 m from the centre, or with feet under the sea floor, the player is still faded back to the trail.

## Sub-features

- `closed-before` in the context phase, S from the beach spawn still respawns the wader on the trail.
- `swim` after the facilitator advances to actions, S walks out past the waterline and keeps going: no frame in `respawning`, feet at the swimming level over deep water.
- `reach` running toward the nearest horizon island lands the player on it: grounded, on dry land, feet on `heightAt`.
- `look` screenshots show the swimmer in the water and the main island seen back from the horizon island.

## How to get to it (user POV)

- Facilitate a room and advance to "Agree actions" (or finish). Walk into the sea from any beach and keep going toward an island on the horizon.

## Driving it with verify.mjs

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs open-sea`. One page creates the room and facilitates as `Walker` in coral.
- **Closed.** It holds S until `window.__player.mode()` reads `respawning`, then waits for `grounded`.
- **Open.** Five `phase/advance` dispatches through `window.__retro.dispatch` reach actions. It records every mode the page passes through, holds S until the feet sit at the swimming level over ground deeper than that, and shoots `swimming-first.png` and, after V, `swimming-orbit.png`.
- **Reach.** It faces the nearest horizon island (from look.json), holds Shift and W, and re-aims as it goes until the player is within 60 percent of the island's radius of its centre. It turns back toward the main island and shoots `on-island.png` and `on-island-orbit.png`. On a timeout it saves `stuck.png` and prints the trip.
- **Proof.** No `respawning` frame after the sea opened, the swimmer's feet at -1.2 over water, the player grounded on dry land on the island, all four shots rendered (sky at the top, no black frame; the orbit shots show the player).

## Gotchas

- Under load SwiftShader can fall to one frame a second. Every step past 250 ms is clamped, so the body moves in game time, not wall time; the timeouts allow for a four-minute trip.
- The look ray steers by mouse movement under pointer lock, so the script tracks where it left the mouse (`turnBy`) instead of assuming the centre.
