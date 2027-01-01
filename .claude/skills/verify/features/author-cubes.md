# Author cubes: card cubes in their writer's colour

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

Each card cube on the island has its body painted in a player's house-head colour when, and only when, the viewer may know whose it is. The viewer's own drafts are in the viewer's colour, on the viewer's client only. Once the facilitator runs Reveal authors, every revealed cube, wherever it is (loose at the monoliths, in a tower, in the crystal socket, flying to or from it, carried, thrown or lying), shows its author's colour. Before that, every revealed cube keeps the card paint (`palette.card` in `art/island/look.json`) for everyone, its writer included, so a shared screen never points at its owner's cards (T81). Other players' face-down blocks always keep it. The column band, the face and the T36 plate stay as they were. Bodies are recoloured per instance on the existing meshes, so draw calls do not grow.

## Sub-features

- `own-drafts` each player's drafts are drawn in their own colour; other players' face-down blocks are the card paint.
- `locked-revealed` before reveal-authors, every revealed cube is the card paint in every world, its writer's included: loose, in a tower, at the crystal socket and carried.
- `after-latch` after reveal-authors, every revealed cube in every world is its author's colour: loose, tower, socket, in flight, carried and lying.
- `draw-calls` the latch adds no cube mesh: `window.__world().cardMeshes`, every mesh that draws card cubes anywhere in the scene, is the same before and after. The T36 plates it adds are one mesh for the loose cubes and one for the towers, however many authors there are, and make at most 3 draw calls a mesh per frame (scene, shadow and ink passes), counted on the plates themselves by `window.__drawsOf(['card-plates'])` over three frames that must agree.
- `no-leaks` no frame before the action holds an `"author":` key or another player's colour on a card; no card object ever holds a player ID.

## How to get to it (user POV)

- Join, write cards at the monoliths: your face-down blocks are your colour.
- The facilitator reveals: every card turns cream, yours included.
- The facilitator runs Reveal authors from the command bar's drawer: every cube takes its writer's colour.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. There is no `--url` mode, because `window.__world` exists only in a dev build.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs author-cubes`. Three contexts spawn at the meadow (`?at=meadow`): A facilitates as `Ana` in coral, B joins as `Ben` in sky, C as `Cyd` in mint.
- **Drafts.** A advances to gather. B and C each add two cards, A one. Within one stepped refresh, every page's `window.__world()` must show its own drafts with `body` equal to its colour and `faceDownBody` equal to the card paint `#FFFDF5`. Screenshot `b-drafts.png`.
- **Loose before.** A reveals. Every page's `cubes` must paint every card `#FFFDF5`. Screenshots `a-loose-before.png`, `b-loose-before.png`.
- **Tower, socket, carry before.** A advances to cluster, makes a theme of one B card and one C card, places another C card on the crystal, and C grabs a B card with a raw `grab` frame then drops it. The same rule must hold for `where: 'tower'`, `'socket'` and the `carried` list.
- **Draw calls.** Counted on the objects, not the whole frame. A whole-frame count either side of the latch also caught other players walking into A's view, eyelids drawn only mid-blink, chimney smoke and drifting clouds, and moved by up to 10 calls between runs on both backends. A shoots the loose cubes (`a-calls.png`) before the plate count.
- **The latch.** A dispatches `authors/reveal`; every view must reach `authorsRevealed` with an author on every card. Every cube in every world must then be its author's colour, including a cube caught `where: 'flying'` after A places another card, the socket cube, and a tower card A grabs and drops. Screenshots `a-loose-after.png`, `b-loose-after.png`.
- **Frames.** Every frame each page received is checked with the shared card-leak rule, plus: no `"author":` key and no player's colour inside any card object before the action.

`result.json` holds every page's cube bodies at each stage, the caught flight, the draw-call counts and the frame counts on both sides of the action.
