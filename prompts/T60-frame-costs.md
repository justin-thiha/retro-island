/poteto-mode Build ticket T60 (Frame costs every tier gets) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`, with benchmark-checklist for every number.
Architect: no.
Branch: `t60-frame-costs` off `main`.
Read first: `CLAUDE.md`, `tickets.md` sections T60 and T58, `docs/open-decisions.md` D12 and D17, `docs/audits/release-2-performance.md` in full, and T74's baseline (`verify-evidence/baseline.json` and the T74 build log rows).

Context. T60 is blocked by T74 and is the first ticket that changes frame cost. The audit found fixes that cost nothing visually; this ticket ships them so High gets faster before any tier exists. Network is out of scope: 9.7 KB/s per client with 12 players never limits the frame. Its PR merges after gate R1 holds.

Data shape. No new state. The fixes, each against the code it changes:

1. Program switching. Skinned and plain meshes share one material in `src/world/character/HouseHead.tsx` (`toon = tintMaterial`, lines 126 to 143, from `src/world/character/arms.ts`), and instanced and plain meshes share one cached material in `src/world/look/toon.ts` (`cache` keyed by paint and options, lines 32 to 51). Three.js then flips the shared depth material's variant on almost every draw. Give skinned and plain meshes their own materials, key the toon cache on whether the mesh is instanced as well, and give each its own depth material (`customDepthMaterial`). Target: the program-switch count drops from about 133 a frame to under 10 with 12 players.
2. Canvas. `src/app/App.tsx` lines 253 to 265 set no `dpr` and no `gl`, so a Retina screen renders at 2 and the context has alpha. Cap the pixel ratio at 1.5. (The context keeps alpha: turning it off measured slower, see `docs/build-log/T60.tsv`.)
3. `public/models/house-head.glb` is 432,780 bytes and uncompressed. Compress it with meshopt as the kit models were (`art/LICENSES.md` line 3), and load it with the meshopt decoder as `src/world/look/kit.ts` line 69 does (`useGLTF(url, false, true)`): `HouseHead.tsx` lines 27 and 251, and `src/world/camera/Hands.tsx` line 64.
4. The local body animates while hidden in first person: `src/world/player/Player.tsx` lines 117 and 218 hide the group, but the mixer in `HouseHead.tsx` line 336 still updates. Skip the update while hidden.
5. The sky allocates every frame: `skyAt` (`src/world/look/sky.ts` line 29) runs from `src/world/look/SkyAndLight.tsx` line 68 and returns about 11 new objects. Write into preallocated objects.
6. The hover preview re-renders on every aim change: `src/app/hud/HoverPreview.tsx` lines 24 to 30 subscribe to the whole `aim`. Subscribe to the aimed kind and id only.
7. A hidden tab still renders. Stop the frame loop on `visibilitychange` (the Canvas `frameloop` at `App.tsx` line 257) and resume on return.

The measuring tools. Use `scripts/perf/`, which T74 committed. `levers.patch` has hunks for `src/world/toys/Eggs.tsx` and `Weapons.tsx`, which T55 deletes; drop those hunks if they remain. The program-switch counter the audit quotes is not in the tools: `measure2.mjs` reads `window.__gp`, but nothing writes it. Add the count to `measure.mjs`'s `instrument()`, which already wraps the draw calls, by wrapping `useProgram` the same way and counting calls per animation frame, and commit it.

Files. `scripts/perf/measure.mjs`, `src/world/character/HouseHead.tsx`, `src/world/character/arms.ts`, `src/world/look/toon.ts`, `src/app/App.tsx`, `public/models/house-head.glb`, `src/world/camera/Hands.tsx`, `src/world/player/Player.tsx`, `src/world/look/sky.ts`, `src/world/look/SkyAndLight.tsx`, `src/app/hud/HoverPreview.tsx`, and `package.json` if the character build gains a compress step.

Out of scope. Any tier, quality toggle or step-down (T58). Shadows, MSAA, ink, smoke and name tags stay as they are.

Verify.

- Explain the number (benchmark-checklist). Run the audit's setup on this build and on its base, interleaved and reversed, uncapped Metal and SwiftShader, 12 players (11 bots): uncapped frame rate, main-thread time per frame, program switches per frame, draw calls and triangles. Report before and after from the same setup with the run-to-run spread; SwiftShader effects under 30% are noise on a loaded machine.
- `npm test`, `npm run typecheck`, `npm run build`, and these features, on SwiftShader and with `--gpu`:

      node .claude/skills/verify/scripts/verify.mjs house-head
      node .claude/skills/verify/scripts/verify.mjs island
      node .claude/skills/verify/scripts/verify.mjs first-person-view
      node .claude/skills/verify/scripts/verify.mjs hover-preview
      node .claude/skills/verify/scripts/verify.mjs camera-ink
      node .claude/skills/verify/scripts/verify.mjs three-player-frame-time

  Compare each against T74's baseline and record old against new.

Traps.

- `gltf-transform optimize` flattens and joins nodes. `HouseHead.tsx` finds nodes by name (`Chimney`, `ChimneyTop`, `Eyes_*`, `Lids_*`, `Door_*`, lines 149 to 175) and drives skinned bones. Compress with meshopt only, keep every named node, and re-run `house-head`. `npm run build:character` (Blender) rewrites the GLB, so add the compress step there too or the next character build undoes this one.
- The visibility pause stops `Player.tsx` line 211's `sendPose`, which runs in the frame loop. Others then see a still body, which is right for a hidden tab; confirm the socket itself stays open and `lifecycle` still passes.
- `InkHull` renders each frame itself at `useFrame` priority 1 (`src/world/look/InkHull.tsx` lines 126 to 176). Material changes must leave its hull swap working: one hull twin per material, so splitting a material adds a hull, which is expected.
