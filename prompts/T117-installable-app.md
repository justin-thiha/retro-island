/poteto-mode Build ticket T117 (Installable app, offline screen and safe updates) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: yes. The service worker sits between every page and every deploy, and its update rule has to agree with T112's protocol window; settle the worker's lifecycle and messages before building.
Branch: `t117-installable-app` off `main`, after T113, T59, T73 and T112.
Read first: `CLAUDE.md`, `tickets.md` sections T117, T112, T73 and T59 and the Release 4 gates table, `docs/open-decisions.md` D19 and D24, `prompts/T112-deploy-skew.md`, `art/phone/phone.json` and its icons (T113), then `index.html`, `vite.config.ts` (`base: './'`, the embed mode), `src/embed.tsx`, `src/app/main.tsx`, `src/app/boot.ts`, `src/app/config.ts` (`assetUrl`), `src/net/room.ts` (status and `outdated`), and the `ReloadOverlay` in `src/app/App.tsx`.

Context. The site is static on Vercel with relative paths (`base: './'`), and T73 lets it run under any sub-path or inside another site's page. T112 made deploy skew safe for pages without a worker. A service worker that caches the shell makes skew more likely, not less, unless it waits for the right moment. Gate P1 applies.

Data shape. Settle these in the architect pass:

- Worker source: `src/sw.ts`, built by a small Vite plugin or `vite-plugin-pwa` in `injectManifest` mode (pick one in the architect pass; either way the precache list comes from the build's own output, not a hand-kept list). Licence notice through the existing `fillLicenceGaps` if a package is added.
- Caches: `shell-<build hash>` precached (index.html, the entry JS and CSS, the Board only chunk, fonts, icons); `world-<build hash>` filled on first fetch (the 3D chunk, `models/`, `stops/`); nothing else. Requests to the room host, any WebSocket, any POST, and any URL with the report's download path go to the network and are never stored. Old caches are deleted on `activate`.
- Lifecycle: no `skipWaiting()` on install. The page asks the waiting worker to activate (`postMessage({ type: 'activate' })`) only when (a) the player is not in a room (join screen, closed screen, dived screen, offline screen), or (b) the room refused with `outdated` and the player pressed Reload. After `controllerchange` the page reloads once.
- Registration: in `src/app/main.tsx` only, never in `src/embed.tsx`'s shared path, so `--mode embed` registers nothing. The worker's scope is the page's own folder (`./`), so a sub-path install works.
- Manifest: `public/manifest.webmanifest` generated at build from `art/phone/phone.json` (name "Retro Island", short name, `display: standalone`, `start_url: "./"`, `scope: "./"`, theme and background colours, plain and maskable icons). `index.html` links it, plus `apple-touch-icon`, `theme-color`, `apple-mobile-web-app-capable` and `apple-mobile-web-app-status-bar-style`.
- Offline screen: `src/app/OfflineScreen.tsx`, shown when boot cannot reach the room host and `navigator.onLine` is false, or when `checkRoom` fails offline. Copy: "You are offline. A retro needs a connection; this page will retry when you are back online." It listens for `online` and retries boot. A drop mid-retro keeps today's reconnect and status badge.
- Update notice: when a waiting worker exists and the player is not in a room, a small notice "A new version is ready" with a Reload button (`[data-update-ready]`).
- Install hint: `beforeinstallprompt` stashed and offered once on the join screen (Android and desktop Chrome); on iOS Safari outside standalone, a one-time line "To install, tap Share, then Add to Home Screen". Never in a room or in `display-mode: standalone`. Dismissal stored per device.

Files. `src/sw.ts`, `vite.config.ts`, `index.html`, `public/` (icons copied from `art/phone/`), `src/app/main.tsx`, a new `src/app/serviceWorker.ts` (registration and the activate rule, with a pure decision helper and test), `src/app/OfflineScreen.tsx`, `src/app/App.tsx` (wire the notice, the offline screen and the outdated path), `src/app/JoinScreen.tsx` (install hint), `README.md` (one paragraph on install and updates), and a new verify feature.

Out of scope. Precaching the 3D world (D24 rejected it). Push notifications. Background sync. Running any part of a retro offline. The Lighthouse check (T118).

Verify.

1. `npm test`, `npm run typecheck`, `npm run build` and `npm run build:embed`. Unit tests for the activate decision: not in a room yes; in a room no; in a room after `outdated` and Reload yes. A build test asserts `dist/` holds `manifest.webmanifest` and `sw.js`, and `dist-embed/` holds neither.
2. Add an `installable` feature against `vite preview` of the built site and the local room server:
   - Installable: the manifest parses with every field above, every icon URL returns 200 with the declared size, and after one reload `navigator.serviceWorker.controller` is set.
   - Offline: with the worker in control, `context.setOffline(true)` and reload; the offline screen shows; go back online and the join screen returns without a manual reload.
   - Never cached: after a full retro, list every cache's keys; none matches the room host, the report or a POST.
   - Safe update: join a room, rebuild with a changed string, let the new worker install; it stays waiting, the page does not reload, and no notice shows in the room. Leave the room (close it as facilitator): the notice appears, Reload activates it and the new string shows. Then repeat with a forced `outdated` (T112's `routeWebSocket` rewrite): Reload lands on the new build in one step.
   - Embed: the `embed` feature still passes and registers no worker.
3. Run `verify.mjs installable`, `embed`, `deploy-skew`, `lifecycle` and `two-players`.

Traps.

- `skipWaiting()` plus `clients.claim()` is the default in most PWA recipes. Here it would swap a live retro's code under it. Do not use it.
- A worker scoped to `/` on Vercel would also catch a downstream host's paths when the app runs under a sub-path. Register with `./` and a relative script URL.
- Vercel caches `sw.js` like any static file unless told otherwise. Add a `Cache-Control: no-cache` header for `sw.js` and `manifest.webmanifest` in `vercel.json`, or updates take a day to reach anyone.
- In dev (`npm run dev`), do not register the worker; a stale dev worker is the classic "my change does nothing" trap. The verify feature runs against the built site.
