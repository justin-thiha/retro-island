# Crystal projection

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

Any player can put a revealed card on the crystal, east of the ridge. The crystal stands on a stone collar fitted to the slope (every corner of its foot sunk into the ground, `plinth` in `src/world/stations/crystal.ts`). It projects the card as an 8.8 by 4.8 m floating card hung 5 m behind the crystal from each viewer, at about head height above the viewer's ground (swung up to 75 degrees aside where the slope behind would lift it overhead), with its theme name above the text, turned toward the viewer and lit by a beam from the socket. The projected card's cube sits in the crystal's socket; when another card replaces it, or a player clears the crystal, the cube flies back to its tower. The crystal station's E opens the board on a picker of revealed cards grouped by theme, with Clear; every revealed card on the gather and cluster boards has a Project button.

## Sub-features

- `refused` placing an unrevealed card's id and placing a made-up id are refused with the same `no-such-card` rejection.
- `station` walking into the crystal's radius shows `[data-station-prompt][data-station="crystal"]` reading "Press E: the crystal"; E opens the board titled "The crystal" on `[data-crystal-panel]`, with `[data-crystal-group]` sections in theme order, then "No theme", and `[data-crystal-clear]` disabled while nothing is projected.
- `project` A's `[data-picker-card="<X>"] [data-card-project]` puts X on the crystal: both views carry `crystal: X`, and both worlds draw the projection visible with X's text and theme name and X's only cube at the socket, in no tower. The picker then shows `[data-crystal-on]` on X.
- `replace` B's `[data-card="<Y>"] [data-card-project]` on the cluster board replaces X with Y: B's world is caught with X's one cube in `crystal.flying`, then both worlds draw Y projected and X's only cube back in its tower slot.
- `clear` A walks back to the crystal, presses E and clicks `[data-crystal-clear]`: both views carry `crystal: null`, both worlds hide the projection, the socket is empty and Y's only cube is back in its tower.
- `eye-level` standing in the station, A's first-person eye looks at most 26 degrees up to the card's centre, and in the orbit view the card's centre sits inside the frame (`a-eye-level-first.png`, `a-eye-level-orbit.png`).
- `readable` every shot faces the projection's drawn centre (`window.__world().projection.centre`): while projected, the middle of the frame holds at least 1000 paper-coloured samples; after the clear, fewer than 300. A shoots from inside the station, B from the ridge stop.
- `glyphs` X's text has accents and Y's an emoji; the projection draws X verbatim and Y without the emoji, because the font lacks it.
- `no-leaks` the D5 scan from `reflections` over every received frame (no token, no author field, no card with a player ID, no card text before its reveal, no mood), plus every view's `crystal` names a card in that view's `cards`.
- `local-font` no request from either page leaves the dev stack's hosts, and each page loads the projection font from the app (`fredoka-latin-600-normal.woff`).

## How to get to it (user POV)

- Walk east from the ridge to the crystal on its plinth. The prompt reads "Press E: the crystal"; E opens the picker. Project puts a card on the crystal, Clear empties it.
- On the board, every revealed card in the gather and cluster panels has a Project button, or "On the crystal" when it is the projected card. The header button "The crystal" switches the open board to the picker and back, which is how the discussion stage, whose vote panel lists no cards, projects without walking.
- Look up from anywhere on the island to read the projected card.

## Driving it with verify.mjs

Preconditions: none; the script launches `dev:all`. There is no `--url` mode, because `window.__retro` and `window.__world` exist only in a dev build.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs crystal`. Two browser contexts: B creates the room and facilitates as `Ben` in sky through the facilitator link, then reloads with `?at=ridge`; A joins as `Ana` in coral with `?at=ridge`. Every page records its WebSocket frames and its requests.
- **Setup.** Through `window.__retro.dispatch`, B advances to gather; A adds three cards (one with accents), B adds three (one with an emoji). A tries to place its own draft and a made-up id (`refused`). B reveals, advances to cluster and creates two themes, `Release flow` holding X and `Signal` holding Y. Both worlds must draw X and Y in towers; their positions are kept as home.
- **Station.** A takes pointer lock, faces the crystal from `window.__stations()` and walks in, then the `station` checks and `a-picker.png`.
- **Project.** A projects X, then the `project` checks. A closes the board and, still in the station, runs the `eye-level` checks. Both shoot the projection (`a-projected-x.png`, `b-projected-x.png`).
- **Replace.** B presses Tab, opens the theme `Signal` on the cluster board and projects Y from it, then the `replace` checks, closes the board, and both shoot (`a-projected-y.png`, `b-projected-y.png`).
- **Clear.** The `clear` checks, then shots `a-cleared.png`, `b-cleared.png`.
- **Evidence.** `frames-a.json`, `frames-b.json`, `requests-a.json`, `requests-b.json` (requests and page errors, written even when a step fails), `result.json` and the screenshots above.

## Gotchas

- `window.__world().crystal.socket` is the socket cube's centre, so a cube at the socket matches it exactly. `cubes` lists the socket cube and any cube in flight along with the tower and loose cubes; a projected card's tower slot stays empty rather than letting the cubes above it drop.
- `projection` is read off the drawn text, so it reports what the font can draw (`projectable` in `src/world/stations/crystal.ts`), not the view's raw text.
- SwiftShader can draw as few as four frames a second with two pages open, so the flight check reads `crystal.flying` rather than sampling positions along the arc.
- The name tags over players are paper-coloured too, which is why a cleared sky is allowed a few hundred paper samples.
