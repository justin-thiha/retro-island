# Water look lab

Look-dev for the shoreline foam (T130). The maintainer picked option A2 (rim and wave line) in the existing white at the lab's starting slider values on 1 January 2027, and dropped the grounding shade and the sun beam. Build to the pick recorded in `../look.json` `sea.foam`; never restyle in code.

## Files

- `lab.html`: the lab. Today's sea beside three foam options, at any retro minute or at minutes 0, 30 and 60 side by side, with sliders for band width, speed, noise scale and fleck density, a reduced-motion toggle, the grounding shade with shadows on and off, the beam trial and a JSON export. It fetches `../look.json` and `scene.json`, so serve the repo root (for example `npx serve .`) and open `/art/island/water/lab.html`; three.js comes from jsDelivr.
- `scene.json`: the game's terrain heights on its 2 m grid, the horizon island meshes, every tree, rock and the shed, and the whirlpool, written from `src/world` so the lab draws what the game draws. Rebuild it with `node art/island/water/scene.mjs` after the island changes.
- `render.mjs`: rebuilds `renders/` from the lab (`node art/island/water/render.mjs`, `--gpu` for Metal).

## Where the game differs from the lab

The game softens every foam edge over one pixel so far foam does not crawl, fades the line and the flecks out near the whirlpool's rim, which would slice them, and starts the clock with the line half way in, so reduced motion still shows it.

## What the lab does not show

Props are rough stand-ins at the game's own places, the whirlpool funnel is a plain cylinder, and the ink is three.js `OutlineEffect` rather than the game's screen-space hull. The foam band, the shore field and the sea material are the parts to judge.
