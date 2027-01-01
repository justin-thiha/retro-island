# Island look hand-off

The design source of truth for the island. T19 builds the kits, terrain, sky and light to it. Build to it; never restyle in code.

The chosen look is **Big Walk bold**: saturated chunky colour, two hard toon steps and a heavy ink outline on everything, under a sky that runs from dawn at the campfire to golden hour at the summit.

## Files

- `look.json`: the palette by role, the toon ramp, the outline, the sky at its three keys, the sun path, the terrain colour bands and one entry per station.
- `lab.html`: the look-dev page the look was set in. It runs on the real terrain (a port of `src/world/ground/procedural.ts`) with the house-head characters from `art/house-head/`. Open it in a browser to see any view at any retro minute. Where `look.json` and the lab disagree, the lab wins.
- `render.mjs`: rebuilds every image below from `lab.html` with the look in `look.json`. Run `node art/island/render.mjs` from the repo root (needs Playwright and network access for three.js).
- `island.png`: the whole island from above.
- `trail.png`: the trail view, looking uphill from the signposts past the monoliths and the stacking ground to the summit. T19's acceptance check is that every station reads from here.
- `sky-00.png`, `sky-30.png`, `sky-60.png`: the trail view at dawn, day and golden hour.
- `throwables.png`: the beach ball, a paper plane in flight and the crate of planes beside the campfire (`look.throwables`, T70).
- `stations/summit-outcomes.png` and `stations/summit-full.png`: a flag per action, a notched teal flag per experiment and a stone lantern per insight (`stations.summit.experimentCloth` and `lantern`, T90), first a usual handful, then 16 flags and 24 insights. The lanterns stand on the rim either side of the walk up, so the stepping stones, the flags and the rating stones stay clear. `stations/summit-drafts.png` has three planted flags, three drafts with their cloth rolled at the pole (`stations.summit.furled`, T93) and two lanterns. `node art/island/render.mjs outcomes` renders only these three.
- `stations/<id>.png`: one study per station, at the middle of its phase window: `fire`, `signs`, `meadow`, `stack`, `ridge`, `summit`. `meadow.png` shows three columns; `meadow-4.png` and `meadow-5.png` show the four and five column arcs (`look.columns` and `stations.meadow.monoliths`, T82).

## What T19 must match

- **Palette.** Every surface takes its colour from a role in `look.palette`. Remap each kit material to the nearest role rather than keeping the kit's own colour. Put the roles in `src/world/look/palette.ts`, generated from or checked against `look.json`.
- **Toon ramp.** One ramp for everything, two steps: texels `[140, 255]` with nearest filtering (`shading.gradientMap`). Hemisphere fill at `shading.ambient` and one sun at `shading.sun`, scaled by the time of day as `light.sunIntensity` describes.
- **Outline.** Ink `#1E2430` on props, plants, clouds, characters and the terrain silhouette. Never on water, sky or flames. `thickness` is the lab's inverted-hull factor, about 2 px at 1080p from game distance; a postprocessing edge pass should match that weight, not the number.
- **Sky and fog.** A vertical gradient from horizon to zenith with a sun disc, colours interpolated across the three keys. Fog is linear from 120 m to 420 m in the horizon colour of the moment.
- **Sun.** `light.sunPath` gives the direction for any retro minute: low over the beach at minute 0, high at 30, low beyond the summit side at 60.
- **Terrain.** Flat-shaded triangles coloured by `terrainBands`, the same height and slope rules as `src/world/ground/Terrain.tsx` with each band mapped to a palette role.
- **Stations.** Each `stations.<id>.props` names what the study shows and which roles it uses. The props in the studies are rough shapes, not the final kit pieces: match their colours, scale and silhouette, then swap in kit models.

## The character in the world

The character uses the island's ramp and outline, not the lab's. `art/house-head/spec.json` says `toonSteps: 3`; that describes the T32 lab only. In the game every house-head is shaded with the two-step ramp and drawn with the island ink outline, as the station studies show. T31 applies this; its prompt says so.

## Known effects to keep in mind

- The terrain outline draws a few thin lines across steep slopes where the ground folds back on itself (see the far slope in `stations/meadow.png`). The look was chosen with them visible. If T19's postprocessing outline draws them too heavily, limit the terrain outline to its silhouette against sky and sea.
- The whole-island view in the lab pushes fog out three times, because that camera sits far outside play range. Every other view, and the game, uses `sky.fogNear` and `sky.fogFar` as written.

## Sources and licences

Every image here is an original render from `lab.html`. No external reference image was used, so none needs a licence. The CC0 kit sources T19 brings in are recorded in `art/LICENSES.md` by T19.
