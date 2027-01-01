/poteto-mode Build ticket T58 (Quality tiers and automatic quality) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`, with benchmark-checklist for every number.
Architect: no. Quality is per device and never crosses the wire.
Branch: `t58-quality-tiers` off `main`.
Read first: `CLAUDE.md`, `tickets.md` sections T58, T59 and T60, `docs/open-decisions.md` D12 (with its D17 amendment) and D17, `docs/audits/release-2-performance.md` in full (the ranked levers and the step-down order are the spec), T60's build log rows for the numbers it left (its final row is the Mac frame time the tiers are tuned against), and T97's log rows for a recent integrated-graphics laptop as a second reference. The weak-laptop run was waived, so no weak laptop has been measured.

Context. D17: every device runs Auto, High, Low or Board only, chosen per device and remembered; Auto starts at High and steps down by itself in the order the audit measured, pixel ratio first. T60 already capped the pixel ratio at 1.5 and fixed the free costs; this ticket adds the tiers on top. Its PR merges after gate R1 holds.

Data shape. Name it first; everything else reads it.

```ts
// src/app/quality.ts, pure
export type Choice = 'auto' | 'high' | 'low' | 'board';
export type Step = 0 | 1 | 2 | 3 | 4 | 5; // 0 High; 1 pixel ratio 1; 2 shadows off; 3 smoke and tags (only above 6 players); 4 ink off; 5 offer Board only
export interface Recipe {
  readonly dpr: number;          // 1.5 or 1
  readonly msaa: boolean;        // creation time only
  readonly shadows: boolean;
  readonly ink: boolean;
  readonly smoke: boolean;
  readonly oneTagOverlay: boolean;
  readonly frameHz: 30 | null;   // null is the display's rate
}
export function recipe(choice: Exclude<Choice, 'board'>, step: Step, players: number): Recipe;
export interface Monitor { readonly step: Step; readonly slowSince: number | null; readonly holdUntil: number }
export function onFrame(m: Monitor, frameMs: number, now: number, players: number): Monitor; // above 33 ms for 2 s steps once, then waits 3 s; never steps up
```

Stored per device next to `src/app/settings.ts` (key `retro-island.settings`, `clampSettings` lines 22 to 30): the choice, and a flag that the last session reached the last step, so the next load starts as Low and says so in one line. `?quality=low` and `?quality=board` override the stored choice for that load.

Where each lever lives today.

- Pixel ratio, MSAA and the frame loop: the `Canvas` in `src/app/App.tsx` lines 253 to 265. MSAA (`antialias`) is fixed when the context is created, which is why the last Auto step carries to the next load. The 30 Hz loop is `frameloop="demand"` with a 30 Hz `invalidate`, as the audit describes.
- Shadows: the sun in `src/world/look/SkyAndLight.tsx` lines 101 to 105 and `shadows` on the `Canvas`. Turning shadows off recompiles every lit material unless both variants are compiled first. `src/world/ShaderWarmup.tsx` compiles once with `compileAsync`; compile the scene with shadows on and with shadows off before the first frame.
- Ink: `src/world/look/InkHull.tsx` lines 108 to 178 renders each frame itself and defines `window.__renderInfo` (line 115). Ink off must keep the scene render and `__renderInfo`: skip the hull pass rather than unmounting the component.
- Smoke: the chimney puffs, posed in `src/world/character/HouseHead.tsx` and drawn for the whole room by `src/world/character/Smoke.tsx` (`SMOKE`).
- Name tags: one drei `Html` per player in `HouseHead.tsx` lines 373 to 378. Low and Auto's tags step swap to one DOM overlay that positions every tag from projected points each frame.
- Board only, for this ticket: the board without the `Canvas` and `World`. T59 then stops downloading the world's code.

The measuring tools. `scripts/perf/` is committed by T74 and gained the `useProgram` counter in T60. Prefer real switches to its patch: map the `dpr`, `aa`, `shadow`, `ink`, `smoke` and `tags` flags onto the quality state in dev builds, so the tiers you ship are what the runner measures. Keep `levers.patch` only for levers with no tier switch, applied to a scratch copy and never to the working tree.

Files. `src/app/quality.ts` and its test, `src/app/settings.ts`, `src/app/SettingsPanel.tsx`, `src/app/JoinScreen.tsx`, `src/app/App.tsx`, `src/world/ShaderWarmup.tsx`, `src/world/look/SkyAndLight.tsx`, `src/world/look/InkHull.tsx`, `src/world/character/HouseHead.tsx`, a name-tag overlay component, a toast, `scripts/perf/`, and a new verify feature.

Out of scope. Code splitting and the Board only bundle (T59). Character frustum culling is optional in the audit; build it only if the 12-player numbers miss Low's target without it.

Verify.

- Unit tests for `recipe` (every choice and step, players at 6 and 7) and `onFrame` (a 1.9 s slow spell does nothing, 2 s steps once, the 3 s wait holds, a fast spell never steps up).
- A new verify feature, `quality`, with its feature doc: joins with 11 bots from `scripts/perf/`, loads `?quality=low`, and asserts under 130 draw calls from `window.__renderInfo()`, which now also reports the tier and step. It also checks `?quality=board` mounts no canvas, and that the stored choice survives a reload.

      node .claude/skills/verify/scripts/verify.mjs quality
      node .claude/skills/verify/scripts/verify.mjs quality --gpu
      node .claude/skills/verify/scripts/verify.mjs settings
      node .claude/skills/verify/scripts/verify.mjs island
      node .claude/skills/verify/scripts/verify.mjs house-head
      node .claude/skills/verify/scripts/verify.mjs frame-rate

- The ticket's measurement with `scripts/perf/`: 11 bots, uncapped frame rate, draw calls and triangles for High and Low, uncapped Metal and SwiftShader, before and after, interleaved. Low must reach at least 3x High's uncapped frame rate with 12 players. Record the table and its spread in a log row.

Traps.

- Toggling `renderer.shadowMap.enabled` on a live scene needs `material.needsUpdate` on every lit material; prewarm both, or the first step hitches for seconds on a weak GPU, which is the hitch the step was meant to remove.
- `frame-rate` drives movement at different frame rates; the 30 Hz loop must keep movement frame-rate independent.
- A step that changes nothing at 3 players (smoke, tags, ink) still costs a toast. Skip steps that cannot apply, such as the tags step in a room of 6 or fewer.
- Name tags are drei `Html` today, and T66 also changes them (they draw over the board). Keep the overlay one component, so T66 has one place to fix.
