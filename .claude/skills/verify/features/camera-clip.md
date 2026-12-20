# Camera clip

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

In the orbit view (V) the camera orbits the player with pointer-locked mouse look and zooms with the wheel between 3 and 22 units (starting at 7, pitch 0.3, each notch a fixed share of the distance), with pitch between 0.06 and 1.25 radians. It never passes through terrain or rocks: each frame it marches the line from the look target (2.6 above the player's feet) towards the orbit position and stops just short of the first point that is within 0.6 of the ground or inside a rock. Pulling in is immediate; easing back out is damped.

## Sub-features

- `orbit` moving the mouse left or right under pointer lock swings the camera around the player; up or down changes the pitch within its limits.
- `first-person-skip` none of this runs in first person, which has no clipping ray.
- `zoom` the wheel moves the camera between 3 and 22 units.
- `terrain-clip` the camera stays at least 0.6 above the terrain along its whole line of sight.
- `collider-clip` the camera stops outside the rocks (covered by the Vitest suite; rocks near the ridge are off the scripted line).
- `ease-out` once the obstacle is gone the camera returns to its orbit distance over about a second.

## How to get to it (user POV)

- Open the app with `?at=ridge` (dev builds only) to spawn at the ridge stop on the mountain.
- Click the canvas to take pointer lock and press V for the orbit view.
- Move the mouse to swing the camera round to the summit side and low, and scroll to zoom out.

## Driving it with verify.mjs

Preconditions:

- No instance needed; the script launches its own and opens `/?at=ridge`.

- **Launch and doctor.** Run `node .claude/skills/verify/scripts/verify.mjs camera-clip`.
- **Orbit into the mountain.** It clicks at (900, 360) to take pointer lock, presses V, saves `before.png`, moves the mouse 560 px left and 100 px up in 20 steps (yaw about 2.57, pitch at the 0.06 floor), sends ten wheel events of +400 (distance at the 22 limit), and waits 2.5 s.
- **Clip.** It saves `clip.png` and reads `__camera.position()`, `__camera.target()` and `__camera.orbit()`, then samples `__ground.heightAt` every 0.05 units along the line from the target to the camera, and along the unclipped orbit line.
- **Proof.** It asserts V switched to the orbit view, the orbit distance is 22, the unclipped orbit line enters the terrain (so the case really needed clipping), the camera sits at least 0.6 above the terrain, no sample between target and camera is under the terrain, and the camera pulled in short of 22. `clip.png` must show sky in the top band, ground at the bottom, the capsule and no black frame.

What `clip.png` should show: the capsule from slightly above and behind on the summit side, standing on the trail stones with the slope dropping away towards the sea, and sky filling the top half. There must be no view from inside the mountain (no flat-shaded back faces, no large single-colour wall, no black).

## Gotchas

- The unclipped orbit end point can lie beyond the mountain on its far slope and so be above ground; the script checks the whole line, not the end point.
- The camera eases back out at a rate of 3 per second, so read its position only after the settle wait.
- Under pointer lock every mouse move turns the camera, so the locking click lands where the swing starts. `page.mouse.wheel` needs the pointer over the canvas.
