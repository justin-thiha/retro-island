# Frame-rate independent movement

Backend: swiftshader. The check needs a renderer the heavy viewport slows by at least 30 percent while each heavy frame stays under the 250 ms clamp. Metal holds 60 fps at 2560 by 1440, so the premise fails (60.0 against 60.1 fps). SwiftShader on a busy machine takes 1.6 to 2.4 s per heavy frame (T54's log), past the clamp, and the distances diverge by design; run it on a quiet machine. Explained failure: `the heavy viewport did not lower fps enough`. Under `verify.mjs all --gpu` a Metal failure with that message is `explained`; any other failure is a `fail`.

Walking covers the same ground per second whether the browser renders at 25 fps or 8 fps. The check runs in first person, the default view. The controller clamps each frame's delta to 0.25 s (so a tab switch does not teleport the player) and integrates it in substeps of at most 1/60 s, so distance and jump arcs do not depend on the frame rate.

## Sub-features

- `same-distance` 3 s of W covers the same planar distance at a normal and a much lower frame rate.
- `spike-clamp` a single frame longer than 0.25 s advances the simulation by only 0.25 s (covered by the Vitest suite, not this script).

## How to get to it (user POV)

- Open the app, click the canvas to take pointer lock and hold W. On a slow laptop the walk should feel slower to update but not slower to travel.

## Driving it with verify.mjs

Preconditions:

- No instance needed; the script launches its own.

- **Launch and doctor.** Run `node .claude/skills/verify/scripts/verify.mjs frame-rate`.
- **Normal run.** It clicks the canvas to lock, starts a requestAnimationFrame counter, holds `KeyW` for 3000 ms, then stops the counter and reads the planar distance, the mean fps and the longest frame. It saves `normal.png`.
- **Heavy run.** It resizes the viewport to 2560 by 1440 (four times the pixels), reloads, locks again and repeats the same walk from the same spawn. It saves `heavy.png`.
- **Proof.** It asserts the app ran in first person, the normal run moved at least 15 units, the heavy run's fps is below 70 percent of the normal fps (measured 8.0 to 8.6 against 25.6 to 33.2), and the two distances differ by at most 10 percent (measured within 0.2 percent). `result.json` holds both distances, both fps values, the longest frame of each run and the ratio.

## Gotchas

- Headless Chromium renders through SwiftShader in the GPU process, so the normal run is only about 20 to 35 fps. Throttling the page's CPU (`Emulation.setCPUThrottlingRate`) barely moves that in the full Chromium build the harness now uses: rate 75 gave a fps ratio of 0.72 to 0.88, and rate 150 swung between 8 fps and 3.7 fps with a 983 ms frame that lost 27 percent of the distance to the clamp. More pixels per frame lowers fps steadily instead.
- If the distance assertion fails, check the longest heavy frame in `result.json`: past 250 ms the clamp is working as intended and the frame is too heavy.
- Key presses are processed at the next frame, so each edge of the 3 s hold can be off by up to one frame. At 7 fps that is about 5 percent per edge, which is why the tolerance is 10 percent.
