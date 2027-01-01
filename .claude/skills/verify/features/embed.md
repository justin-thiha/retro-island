# Embed in another site's page

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

Another site's page mounts the whole game into an element of its own, names the room server and where the models are served from, and can take the game away again without a trace. The page in `index.html` uses the same entry, and its build runs from any path.

## Sub-features

- `mount` the host page calls `mountRetroIsland(element, { roomHost, assetBase })` from `dist-embed/retro-island.js`, and a player joins and walks in a room on that server.
- `unmount` `unmount()` leaves the element empty: no canvas, no open socket, no frame sent, no `window.__*` key and no GSAP global.
- `early-unmount` a mount taken away before its room exists leaves the address bar alone, and its old handle cannot disturb a later mount.
- `remount` a second mount on the same page opens a different room with one player in it.
- `sub-path` every model is fetched under the path the host chose, never from the site's root, and the ordinary page build does the same from a folder it was not told about.
- `no-off-site` the embedded game reaches only the host's own server and the room server.
- `no-install` the embed build ships no service worker, manifest or icons, and registers no worker on the host's page (T117).

## How to get to it (user POV)

- Run `npm run build:embed`, serve `dist-embed/` at `/retro/` beside `examples/embed/index.html`, and open `/?room=<room server host>`.
- Press Open the retro, join and walk. Press Escape, then Leave the retro. Press Open the retro again.

## Driving it with verify.mjs

Preconditions: none beyond the baseline. There is no `--url` mode: the feature makes its own two production builds, `dist-embed/` and `dist/`, and serves them with the example page from one static server that answers 404 for anything else.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs embed`. The room server is the one the run launched.
- **First mount.** `Ana` joins in coral through the example page's button, clicks the canvas and holds W until the positions her page sends are more than 1 metre from the first. `first-mount.png`.
- **Unmount.** The page clicks its own button while the pointer is still locked in the game, which calls `unmount()`. The pointer must come free. Every socket must close, the element must have no child nodes, the page no canvas and no `window.__*` or GSAP key it did not have before the first mount, and no frame may be sent in the next 1.5 seconds. `unmounted.png`.
- **Early unmount.** The script mounts with no `assetBase`, unmounts while the request that creates its room is held open, lets it through (201) and requires an empty fragment.
- **Second mount.** `Ben` joins in sky and walks. The room ID must differ from Ana's and the `welcome` must list one player. Calling the early mount's `unmount()` again must leave Ben's canvas up and a further mount refused. `second-mount.png`.
- **Sub-path.** A fresh context opens the ordinary build at `/site/`, which must fetch nothing of the island until it joins (T59). Every `.glb` request of the run must start with `/retro/models/` or `/site/models/`, with at least one of each.
- **Evidence.** `result.json` (rooms, distances walked, what unmount left, model paths, off-site origins) and the screenshots above. Written even when a step fails.

## Gotchas

- These are production builds, so the dev hooks do not exist. The walk is read from the `pos` frames the page sends.
- A key pressed before the page has handled `pointerlockchange` is ignored, so the script waits a second after the lock.
- The room link stays in the address bar after an unmount. The example page clears it, which is why its second mount opens a new room; a host that keeps it returns the player to the same room.
- The embed build has no room server of its own unless `VITE_ROOM_HOST` was set when it was built, so a host that leaves `roomHost` out sees the join screen report it as not configured.
