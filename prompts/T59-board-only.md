/poteto-mode Build ticket T59 (Board only, loaded without the 3D world) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`, with benchmark-checklist for every number.
Architect: no.
Branch: `t59-board-only` off `main`.
Read first: `CLAUDE.md` (the board and the world are two views of one state), `tickets.md` sections T59 and T58, `docs/open-decisions.md` D8 and D17, `docs/audits/release-2-performance.md` "Bundle and first frame", and T58's `src/app/quality.ts` and build log.

Context. D17: Board only skips the 3D world entirely, loads none of its code or assets, and keeps every retro action. After T58, Board only already renders the board without the `Canvas`, but the world's code still ships in the one chunk the audit measured at 1,584 KB (462 KB gzipped), 581 KB of it three. Its PR merges after gate R1 holds.

Data shape. One lazy boundary and nothing else new.

```ts
// src/app/App.tsx
const IslandView = lazy(() => import('../world/IslandView')); // Canvas, World, ShaderWarmup and the world-only overlays
```

`Island` in `src/app/App.tsx` lines 221 to 284 splits in two: the part every tier needs (the room view, `RetroProvider`, `Board`, the status badge) stays in the entry chunk; the `Canvas` (lines 253 to 265), `World`, `ShaderWarmup` and the world-only overlays move behind `IslandView`. The `RoomClient` is created in `Room` (`App.tsx` line 121) and outlives both, so switching tier mid-retro never rejoins.

What drags three into the entry chunk today, each a static import to cut:

- `src/app/clientStore.ts` line 4 imports `sameAim` from `src/world/aim.ts`, which imports `Raycaster` from three (line 1). Move `Aim` and `sameAim` to a three-free module.
- `src/app/StationPrompt.tsx` line 5 imports `stationById` from `src/world/stations/registry.ts`, which imports `Campfire`, `Signposts`, `CrystalStation` and the fixtures (lines 4 to 8). Split the station data (`station.ts` already holds `SPOTS` and `openFor`) from the component registry, and have the prompt read the data.
- `src/app/App.tsx` lines 4 and 5 import `World` and `ShaderWarmup`.
- Module-level preloads start downloads on import: `useGLTF.preload(MODEL, false)` in `src/world/character/HouseHead.tsx` line 27 and `preloadKit` in `src/world/look/kit.ts` line 93. Behind the lazy boundary they run only when the island mounts, which is what the ticket wants.

Files. `src/app/App.tsx`, a new `src/world/IslandView.tsx`, `src/app/clientStore.ts`, `src/world/aim.ts` and the new three-free module, `src/app/StationPrompt.tsx`, `src/world/stations/registry.ts`, `src/board/Board.tsx` (it takes the `canvas` element for focus; make it optional), and `vite.config.ts` only if the split needs a manual chunk rule.

Out of scope. New tiers or Auto steps (T58). Touch walking on phones (not planned for Release 2).

Verify.

- `npm run build`, then measure the chunks from the build output and the sourcemap, before and after: the entry chunk and the Board only page gzipped (target under 150 KB), and the world chunk. Measure the join screen's first paint before and after (Playwright `performance.getEntriesByType('paint')`, five runs, median). Record both tables in log rows.
- A verify feature, `board-only` (or a new case in T58's `quality` feature), that loads `?quality=board`, joins, and asserts: no `canvas` element, `HTMLCanvasElement.prototype.getContext` never called with a WebGL type (wrap it in an init script), no request for a world chunk or any `.glb`, a card written and revealed through the board, and a switch to the island and back without a new `welcome` for the same player.

      node .claude/skills/verify/scripts/verify.mjs board-only
      node .claude/skills/verify/scripts/verify.mjs board-shell
      node .claude/skills/verify/scripts/verify.mjs reflections
      node .claude/skills/verify/scripts/verify.mjs two-players

      node .claude/skills/verify/scripts/verify.mjs follow

  plus `--gpu` runs of the same. In `follow`, C stands in for Board only by loading the app with its `Canvas` stubbed out (T86 merged first): load C with `?quality=board` instead and drop the stub.

Traps.

- The verify skill treats a `canvas` as proof of joining ("waiting for `canvas` waits for the join", `.claude/skills/verify/SKILL.md`). In Board only, wait for the board or `window.__retro` instead.
- The dev hooks (`window.__player`, `__camera`, `__world`) are defined by world components. In Board only they do not exist; the doctor (`verify.mjs doctor`) requires them, so the Board only feature must not run the doctor's world checks.
- A type-only import (`import type`) does not pull a module into the chunk; a value import does. Check with the sourcemap, not by reading imports.
- A Board only player sends no position. Others keep seeing their last pose; that is expected, and the player should show as present in the room list.
