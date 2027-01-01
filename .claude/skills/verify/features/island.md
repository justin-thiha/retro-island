# Island look

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

The island drawn in the chosen look from `art/island/`: toon terrain in palette bands, Kenney kit trees, rocks and props under one two-step ramp, ink hulls on everything but water, sky and flames, and a gradient sky whose sun follows retro time. This feature shoots every station for comparison with its reference render and checks the draw-call budget.

## Sub-features

- `stations` each stop shot from `?study=<stop>-approach` (looking at it from the trail) and `?study=<stop>` (the framing of `art/island/stations/<stop>.png`), with the retro's props populated: three moods logged at the campfire, four previous actions on the signposts with one knocked down, cards at the meadow, two themes and two players at the stack, a vote and a running topic at the ridge, two planted flags at the summit.
- `trail` `?study=trail` matches the framing of `art/island/trail.png`; `?study=island` matches `island.png`.
- `sun` `?study=trail&minute=<0|30|60>` holds the sky at that retro minute; compare with `sky-00.png`, `sky-30.png` and `sky-60.png`.
- `budget` every shot reads `window.__renderInfo()`: the last whole frame's draw calls and triangles, the calls by pass (`scene`, which includes the shadow map, and `ink`), and the meshes drawn and how many cast shadows. After the three-player shots, Ana and Ben leave and Cyd shoots `summit-solo` and `trail-solo`; either at 150 calls or more fails (D12). The three-player shots are reported as `crowded`, because each house-head in view adds 4 calls (its paints, its window panes, one ink hull and one shadow), one out of view adds only its shadow call, the whole room's smoke adds one or a few more, and the full-room budget is T22's.
- `mixed` every shot's `mixed` (materials drawn by more than one kind of mesh, which makes three.js resolve programs every frame) must be 0 (T60).

## How to get to it (user POV)

Walk the trail from the campfire to the summit. In dev, `?study=<view>` holds the camera on a reference framing and `&minute=<m>` holds the sky at a retro minute.

## Driving it with verify.mjs

Run `node .claude/skills/verify/scripts/verify.mjs island`. Three contexts join (Ben facilitates in sky, Ana in coral, Cyd in mint). Ben drives the phases through `window.__retro.dispatch`; Cyd's page reloads with each `?study=` framing and takes the shots. Evidence is one PNG per shot and `result.json` with each shot's `calls`, `triangles` and top-of-frame sky share, plus the busiest view. Judge each PNG against its reference by eye; the script asserts only the budget, `mixed` and a clean console.
