/poteto-mode Build ticket T19 (Island from CC0 kits under one toon shader) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t19-island-art` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T19 and the gates, the design hand-off from T33 in `art/island/` (chosen palette, shading and outline settings, station sketches and references), `docs/design.md` References and World, `docs/open-decisions.md` D7 and D12, then `src/world/` (the `Ground` interface from T20 and the station registry from T28).

Run only after G2 is green: T06, T07, T08 and T15 each have a `done` row in their `docs/build-log/` file on `main`. If any is not, stop and report. Stop at the G3 art freeze (Sunday night) whatever state the work is in, and leave `main` working.

Context. The maintainer set the look in T33; match `art/island/` rather than inventing a new direction. The look is the feel of Big Walk and Peak (chunky saturated blocks, pastel characters, a stylised mountain, campfire rests), not their assets. Everything new is CC0.

Shape.

- Assets: choose from Quaternius and Kenney CC0 nature and prop kits. Download them, keep only the pieces used, and optimise with `@gltf-transform/cli` (dedupe, prune, meshopt) into `public/models/kit/`. Record each source URL and licence in `art/LICENSES.md`.
- One material system: every kit mesh and the procedural terrain get a toon material with the shared two-step gradient map from `art/island/look.json` (`shading.gradientMap`) and colours remapped to its palette roles in `src/world/look/palette.ts`. Outlines through `@react-three/postprocessing`, matched to `look.json`'s outline: ink `#1E2430` at about 2 px, on props, plants, characters and the terrain silhouette, never on water, sky or flames.
- A new `Ground` implementation for the island keeps the T20 interface, so movement code does not change.
- Stations: each registry entry's `Render` swaps its placeholder for kit pieces. Behaviour stays untouched.
- Sky and light: a gradient sky and one directional sun whose angle follows elapsed time since `view.startedAt` (dawn at the campfire, golden hour by the summit), with fog. Take the colours at each key, the sun path, light intensities and fog distances from `look.json` `sky` and `light`.
- Budget from D12 from the start: instance repeated pieces, one shadow-casting light, under 150 draw calls. Log the draw-call and triangle counts from `renderer.info`.

Out of scope. The character (T31), the automatic quality fallback (T22).

Verify. Screenshot each station from the trail approach and from the station itself, and compare against `art/island/stations/<id>.png` and `art/island/trail.png`. Log `renderer.info` counts at the busiest viewpoint. Walk the full trail with the verify skill to confirm movement and interaction still work.
