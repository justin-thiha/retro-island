/poteto-mode Build ticket T73 (Embed entry and runtime room config) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. One entry function and one config object; the shape is below.
Branch: `t73-embed-entry` off `main`, after T72.
Read first: `CLAUDE.md`, `tickets.md` sections T73 and T72, `docs/open-decisions.md` D15 and D19, `prompts/T72-node-room-server.md`, then `src/app/main.tsx`, `src/app/App.tsx` (lines 20, 33 to 71), `src/world/look/kit.ts` (lines 41 and 94), `src/world/character/arms.ts` (line 6), `src/world/character/HouseHead.tsx` (lines 27 and 300 to 326), `vite.config.ts` and `index.html`.

Context. Another host page mounts the whole app into an element with its own room host and asset base, so a downstream deployment needs no fork (D15, D19). The Vite page uses the same entry.

Data shape.

```ts
// src/embed.ts, the public entry
export interface RetroIslandConfig {
  readonly roomHost?: string;   // falls back to import.meta.env.VITE_ROOM_HOST
  readonly assetBase?: string;  // falls back to import.meta.env.BASE_URL; ends with '/'
}
export function mountRetroIsland(element: HTMLElement, config?: RetroIslandConfig): { unmount(): void };
// src/app/config.ts, read by everything that needs either value
export function roomHost(): string | undefined;
export function assetUrl(path: string): string;   // assetUrl('models/house-head.glb')
```

- `src/app/main.tsx` becomes a call to `mountRetroIsland(document.getElementById('root')!)`; the dev-only labs (lines 9 to 12) stay in `main.tsx` behind `import.meta.env.DEV`.
- Room host. `ROOM_HOST` is a module constant (`App.tsx` line 20) read at import. It becomes `roomHost()`, set by the mount before the first render.
- Assets. `kitUrl` (`kit.ts` line 41) is an absolute `/models/kit/...` path, which breaks under a sub-path; `MODEL` (`arms.ts` line 6) uses `BASE_URL` at import. Both go through `assetUrl`. Vite's own hashed assets (CSS, fonts) need `base: './'` in `vite.config.ts`, or `experimental.renderBuiltUrl`, so they resolve relative to the script.
- Unmount. `unmount()` calls `root.unmount()` and leaves nothing behind: the module-level `boot` and `creating` (`App.tsx` lines 69 to 71) move into the mount's closure or reset on unmount; event listeners and dev hooks clean up in their effects.

Files. `src/embed.ts`; `src/app/config.ts` and test; `src/app/main.tsx`; `src/app/App.tsx`; `src/world/look/kit.ts`; `src/world/character/arms.ts`; `src/world/character/HouseHead.tsx`; `vite.config.ts` (a library build of `src/embed.ts` beside the page build, if the host needs a single script); an example host page under `examples/embed/` that mounts twice under a sub-path; `README.md` (one section on embedding).

Out of scope. A web component or iframe wrapper. Theming from the host. More than one app instance on a page at once (state the limit in the README).

Verify.

- `npm test`, `npm run typecheck`, `npm run build`. Unit tests for `roomHost()` and `assetUrl()` precedence.
- A verify feature, `embed`, with its doc: serve `dist/` under `/retro/`, open the example host page, mount with a `roomHost` pointing at T72's Node host, join, walk, unmount, and assert that the element is empty, no `window.__*` key the app set remains in a production build, and no request went to a root-relative `/models/` path. Then mount again and join a second room.

      npm run build
      node .claude/skills/verify/scripts/verify.mjs embed
      node .claude/skills/verify/scripts/verify.mjs lifecycle
      node .claude/skills/verify/scripts/verify.mjs house-head

Traps.

- Two preloads run at import, before any config exists: `useGLTF.preload(MODEL, false)` (`HouseHead.tsx` line 27) and the kit preload (`kit.ts` line 94). Move them into the mount, or they fetch from the build-time base.
- `window.__characters` (`HouseHead.tsx` line 322) is set with no `import.meta.env.DEV` guard and never deleted, so it leaks into production and survives unmount. Guard it and delete it in the cleanup. The other hooks are guarded already; check each with a production build.
- The app owns the URL fragment for room links (`App.tsx` lines 43 to 66 read `location.hash` and call `history.replaceState`). A host page with its own fragment routing will fight it. Document that the app needs the fragment, or add a config hook for reading and writing the room link; do not silently drop the facilitator token from the fragment (D3).
