# Shoreline foam

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

The sea carries flat white foam (`art/island/look.json` `sea.foam`, option A2 of `art/island/water/lab.html`): a thin hard-edged rim at every waterline, a line that rolls in to it, and sparse flecks offshore. `src/world/ground/shore.ts` bakes the distance to the drawn waterline once at load and `src/world/look/foam.ts` paints the foam on the sea's own material, so it adds no draw call.

## Sub-features

- `foam` the beach and the whole island show foam at minutes 0, 30 and 60. The summit out to sea and the whirlpool are shot at the same minutes for the eye only: clouds and the funnel move there and would pass for foam.
- `reduced-motion` the foam's clock stands still under the reduced motion setting and runs without it.
- The band's even width and the horizon islands are unit-tested in `src/world/ground/shore.test.ts`. That the foam fades out before the whirlpool's rim is seen only in the shots.
- No check here counts draw calls: hiding the foam leaves its mesh drawn. Compare builds with `scripts/perf/`.

## Driving it with verify.mjs

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs shore-foam`.
- **Views.** One page with reduced motion on loads each `?study=<view>&minute=<m>`, then shoots it twice without the foam and once with it through `window.__foam.show(on)`; the pixels that change are the foam.
- **Motion.** A second page with motion allowed reads `window.__foam.time()` two seconds apart.
- **Evidence.** One screenshot a view and `result.json` with the foam pixels of each. Look at the shots for foam on dry sand and a seam at the whirlpool: no check covers those.

## Gotchas

- The page stores High quality along with reduced motion. On Auto a slow backend turns the shadows off between two shots, which changes far more than the foam.
