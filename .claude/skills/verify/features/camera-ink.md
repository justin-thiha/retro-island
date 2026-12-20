# Camera framing and ink

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

The orbit view (V) opens over the shoulder: 7 units from a look target 2.6 above the feet, pitch 0.3, with its own field of view (default 55 degrees, separate from first person's). The house-head reads in the lower middle of the frame with the trail ahead in view. Every outlined surface carries an ink hull drawn in screen space: `art/island/look.json` `outline.widthPx` CSS pixels (times the device pixel ratio) up close, easing to `farWidthPx` between `thinFrom` and `thinTo` metres, with depth untouched so hidden back faces never come forward as smears.

## Sub-features

- `framing` spawn, the trail and a station all open the orbit at distance 7 and 55 degrees.
- `settings-kept` settings stored before the orbit had its own field of view keep their first-person value (100 stays 100) and the orbit takes 55.
- `ink-width` the ink is 1 to 2 px wide at 1x DPR and about twice that at 2x, with no wide halo runs.

## How to get to it (user POV)

- Open the app, click the island, press V. Walk up the trail with W; open `?at=signs` for a station.

## Driving it with verify.mjs

Preconditions:

- No instance needed; each view gets a fresh browser.

- **Launch and doctor.** Run `node .claude/skills/verify/scripts/verify.mjs camera-ink`.
- **Views.** `spawn` (stored settings `{"fov":100,"sensitivity":1}`), `trail` (W for 0.9 s after V), `station` (`?at=signs`) and `spawn-dpr2` (device scale factor 2). Each clicks the canvas, reads the first-person field of view, presses V, waits, and saves `<view>.png` plus 4x nearest-neighbour crops `<view>-centre-x4.png` and `<view>-far-x4.png` (distant trees).
- **Ink width.** Inside the scene region (x 0 to 950, y 110 to 510 CSS px, clear of the HUD, the station prompt, the command bar and the controls hint above it) every pixel within 28 of the ink colour gets the shorter of its horizontal and vertical ink runs as its width.
- **Proof.** It asserts the stored 100 degrees reads back in first person; every view is in orbit at 55 degrees and distance 7 with the camera no further than 7 from the target; at least 1000 ink pixels per DPR squared; median width at most 2 px per DPR, 90th percentile at most 3 px per DPR and under 2 percent of ink pixels wider than 4 px per DPR both ways; the 2x median is at least 2 px; W moved the player at least 3 units up the trail.

## Gotchas

- Before T54 the same measure read median 2, 90th percentile 4 and 3.3 percent wide pixels at 1x DPR (`verify-evidence/camera-ink/before`, the old 15 unit, 75 degree framing). `before-after-far-trees-x3.png` sets a crop of the old hull beside the new one.
