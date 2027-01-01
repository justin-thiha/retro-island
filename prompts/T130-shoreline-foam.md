/poteto-mode Build ticket T130 (Shoreline foam) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `shoreline-foam` off `main`.
Read first: `CLAUDE.md`, `tickets.md` T130, `docs/open-decisions.md` D17 and D22, `art/island/water/README.md` and `lab.html` (option A2), `art/island/look.json` `sea`, then `src/world/ground/Terrain.tsx`, `height.ts`, `src/world/look/toon.ts` and `src/app/motion.ts`.

Context. The sea is one flat translucent disc. A foam band keyed to depth is uneven: a 0.3 m depth band is 0.45 m wide at its narrowest and 11.6 m at its widest round the main island. So the band follows distance to the waterline the land mesh draws.

Data shape. A byte per texel of signed distance to the nearest drawn waterline, negative under land, on a square grid at half a metre a texel. Every land triangle that crosses y = 0 gives one waterline segment.

Files. `src/world/ground/shore.ts` and its test; `src/world/look/foam.ts` for the patched sea material; `Terrain.tsx`; a verify feature `shore-foam`.

Verify. `npm test`, the features in T130 on both backends, then `scripts/perf/` with 3 and 12 players looking at the sea.

Traps. Bake from the land mesh, not from `heightAt`, or the band sits off the visible waterline. The terrain square stops at 140 m and the horizon islands are a separate mesh. Foam thinner than a pixel flickers: soften its edge by screen size.
