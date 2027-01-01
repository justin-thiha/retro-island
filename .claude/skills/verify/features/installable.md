# Installable app

Backend: either.

The site installs to a phone or desktop home screen, opens from the browser's own store on a repeat visit, says plainly when it is offline, and never changes version under a live retro (T117). A service worker stores the page's own files when it installs and the 3D world the first time it is used. It answers for files of the build only, so the room server, cards and the report are never stored. A new version waits until every page of the site is closed or someone presses Reload: from the notice outside a room, from the `outdated` overlay, or from the notice that the island could not load.

## Sub-features

- `install` at the site's root and in a folder of it: the manifest's fields, every icon at its declared size, a worker whose scope is that folder and which controls the page after one reload, nothing in `Page.getInstallabilityErrors` but the private window, and a repeat visit answered without the network. Updating the folder's install leaves the root's caches alone.
- `offline` a reload with no network shows `[data-offline-screen]` for an empty address, for a room link this browser has not joined, and for one it has. Back online each carries on with no reload, and the empty address creates exactly one room.
- `caches` after cards are written and revealed on Board only, no file of the 3D world is stored. After the report is downloaded, and again after the island is opened, every stored address is a file of the build and none holds the card's text. The island then opens from the store.
- `update` with a player in a room and a second build served, the new worker waits: no reload, no notice, the same socket. A second tab outside the room shows `[data-update-ready]`, and its Reload opens the new build and leaves the first tab alone. After the room closes the first tab shows the notice, and Reload opens the new build.
- `outdated` a join refused `outdated` with a new build served reloads onto it in one load. With no newer build, Reload takes the page from the network within 8 seconds.
- `island-gone` the island is asked for after a deploy has removed its file. Reload opens the new build in the same room, not the stored page that would ask for the missing file again.
- `other-tab` a tab in a room on Board only still opens its island after another tab's Reload has put the second build in charge.
- `joined-while-reloading` Reload waits behind another tab's slow download. A player who joins a room meanwhile is not reloaded out of it.
- `half-deploy` with the new `sw.js` up and the old page still served, the new worker does not install. Once the deploy is whole the notice shows and Reload opens the new build.
- `withdrawn`, `withdrawn-forbidden` and `withdrawn-to-page` every file is missing for one visit, which must not cost the install or show the notice. Then the site is back on a version with no `sw.js`, answered with a 404, a 403 or the page. The next visit shows the notice, and Reload opens that version with no worker left.
- `emptied` with the stored files cleared and the worker kept, one visit stores them again and the app opens offline.
- `models` a model keeps its name between builds and may sit in the browser's own cache. The second build asks the site before it stores one.
- `model-missing` with one model missing, the could-not-load notice shows, and Board only goes back to the board.
- `island-styles` with the island's stylesheet missing, the board stays beside the could-not-load notice. Reload with the whole site down keeps the install; once a new build is up, Reload opens it with its island.
- `hint` on an emulated iPhone the join screen says how to install without moving Join, and a dismissal lasts. In a room there is none. On a laptop the browser's prompt is held back and opened by Install, once.

## How to get to it (user POV)

- Install: open the site in Chrome and press Install on the join screen, or in Safari on an iPhone tap Share, then Add to Home Screen.
- Offline: visit once, turn off the network, and open the site again.
- Update: keep a tab open across a deploy, open a second tab, and look for `A new version is ready`.

## Driving it with verify.mjs

Preconditions: none beyond the baseline. There is no `--url` mode: the feature makes two production builds in a temporary folder, the second titled `Retro Island, second build`, and serves one or the other from its own static server. It never touches `dist/`.

- **Launch.** Run `node .claude/skills/verify/scripts/verify.mjs installable`. The room server is the one the run launched. The same build is served at `/` and `/retro/`.
- **Deploys.** Swapping the served folder is the deploy. The script then calls `registration.update()`, waits for the install to end and requires `registration.waiting`.
- **Bad deploys.** `installableDeploys` runs the cases from `other-tab` to `island-styles` side by side, each on its own server, which picks a build for each file, swaps the file, drops the connection or holds the request.
- **Reloads.** A page is marked with `window.__load`, which a reload clears. The version a page runs is read from its title, which the second build sets from its own entry script.
- **Outdated.** The same `routeWebSocket` rewrite as `deploy-skew`.
- **Evidence.** `result.json` (scopes, the caches' addresses, timings, page errors per case), `report.html`, and screenshots of the offline screen and the update notice (`-phone` at 390 by 664 and `-laptop`), the hint (`hint-phone.png`, `hint-phone-creator.png`, `hint-laptop.png`), the room with an update waiting and the closed screen after it. Written even when a step fails.

## Gotchas

- These are production builds, so the dev hooks do not exist. Phases are read from the HUD.
- Playwright's contexts are private windows, so Chromium always reports `in-incognito`. The script ignores that one error.
- Headless Chromium never fires `beforeinstallprompt` and has no `navigator.standalone`, so the script supplies both. Neither a real install nor iOS Safari is covered.
- The first visit to a page is not controlled by its worker. Every case loads the page twice before it relies on the store.
- To see the check fail, add `worker.skipWaiting()` to the `install` listener in `src/pwa/sw.ts`: the run stops at `the new worker did not wait`.
