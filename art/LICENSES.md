# Third-party art

Every model the game loads from `public/models/kit/` comes from the kit below. Each file is the kit's GLB, optimised with `@gltf-transform/cli optimize` (flattened, joined, deduplicated, pruned and meshopt-compressed). Its materials are remapped to palette roles at load time in `src/world/look/kit.ts`, so the kit's own colours never reach the screen.

## Nature Kit (2.1) by Kenney

- Source: https://kenney.nl/assets/nature-kit (archive `kenney_nature-kit.zip`, created 29 April 2020)
- Author: Kenney (www.kenney.nl)
- Licence: Creative Commons Zero, CC0 1.0 (http://creativecommons.org/publicdomain/zero/1.0/). Credit is not required; it is given here anyway.

| File in `public/models/kit/` | Kit file | Used for |
|---|---|---|
| `tree_fat.glb` | `Models/GLTF format/tree_fat.glb` | round lowland trees |
| `tree_pineTallA.glb` | `Models/GLTF format/tree_pineTallA.glb` | pines above the pine line |
| `stone_largeD.glb` | `Models/GLTF format/stone_largeD.glb` | boulders, the summit cairn, the parking cave rock |
| `stone_largeF.glb` | `Models/GLTF format/stone_largeF.glb` | monolith plinths |
| `flower_redA.glb` | `Models/GLTF format/flower_redA.glb` | meadow flowers |
| `campfire_stones.glb` | `Models/GLTF format/campfire_stones.glb` | the campfire's stone ring |
| `campfire_logs.glb` | `Models/GLTF format/campfire_logs.glb` | the campfire's kindling |
| `log_large.glb` | `Models/GLTF format/log_large.glb` | log benches at the campfire and the ridge |

## Original work

`public/models/house-head.glb` is built from an empty Blender scene by `art/house-head/build.py`, then compressed with `@gltf-transform/cli meshopt` (both steps are `npm run build:character`). Everything under `art/house-head/` and `art/island/` is original to this project, rendered from its own look-dev pages.

`public/stops/*.webp` are the facilitator console's island thumbnails: `art/facilitator/backdrops/`, this project's own island screenshots, resized to 540 px wide.
