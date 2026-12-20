# Walk the capsule

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

The player is a capsule on a procedural island under a blue sky. It spawns on the beach beside the campfire stop in first person, looking inland along the trail of pale stepping stones towards the mountain, with the capsule hidden and the player's forearms in view. Holding a movement key walks relative to the facing direction. In the orbit view (V) the capsule shows and the camera follows it with damping.

## Sub-features

- `walk-forward` W or ArrowUp walks away from the camera.
- `walk-back` S or ArrowDown walks towards the camera.
- `strafe` A or ArrowLeft and D or ArrowRight walk sideways.
- `run` holding Shift raises the speed from 11 to 19 units per second.
- `jump` Space jumps about 1.9 units high.
- `slopes` steep ground off the trail slows and then blocks walking uphill; downhill is never blocked; within 4 units of the trail nothing blocks.
- `release-on-blur` switching away from the window releases every held key.
- `walk-hint` the first walk key hides the walk line of the controls hint (see `controls-hint.md`).

## How to get to it (user POV)

- Open the app, type a name, pick a colour and press Join. The player spawns at x -48, z 63 with yaw -PI/4, so forward is towards +x and -z.
- Click the canvas to take pointer lock, then hold W, A, S, D or the arrow keys.

## Driving it with verify.mjs

Preconditions:

- No instance needed; the script launches its own.

- **Launch and doctor.** Run `node .claude/skills/verify/scripts/verify.mjs walk-capsule`. It starts `dev:all`, joins as `Walker` in coral through the join screen, then checks the page title, canvas, renderer and the dev hooks `window.__player`, `window.__camera` and `window.__ground`.
- **Focus.** The script clicks `canvas`, waits for pointer lock and two animation frames.
- **Before.** It saves `before.png`, reads `window.__player.position()` and lists the controls hint lines.
- **Walk forward.** It holds `KeyW` for 1000 ms, then releases it.
- **After.** It saves `after.png`, reads the position and the hint lines again.
- **Proof.** It asserts the app loaded in first person, the planar distance is between 6 and 13 units, the heading is the facing direction (+x and -z), the walk hint line was shown before and hidden after, both screenshots show sky in the top band, ground at the bottom, at least 100 player-coloured samples (the hands) and no black frame, and no page errors occurred.

Run, jump and strafe are not scripted. Drive them by hand with the same flags and hooks: hold `ShiftLeft` with `KeyW` and expect about 19 units per second; press `Space` and watch `__player.mode()` read `airborne` and then `grounded`.

## Gotchas

- `__player.position()` is the feet position on the ground, not the capsule centre.
- Slopes slow the walk, so the 1 s distance depends on where the capsule spawns. The 6 to 13 window covers the gentle beach rise at the default spawn.
- In first person nothing of the player moves on screen but the hands. Judge movement by the trail stones and by the numeric delta.
- `npm run preview` serves a production build with no dev hooks; the doctor fails there by design.
