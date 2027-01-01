# Render performance baseline, 31 December 2026

Run on 31 December 2026 against `285505c` (origin/main) on the M4, ANGLE Metal, headless Chromium, with other test suites running (load average 13 to 20). It rechecks `release-2-performance.md` (15 December) after #117 merged each house-head into one mesh, #138 baked the summit, T58 shipped the tiers and T94 the particle pool. Labels as before: **measured**, **inferred**, **guess**.

The worst view is the summit after a whole retro (40 outcomes: 16 planted flags, 8 drafts, 16 lanterns), authors revealed, every other player a bot standing in view. `scripts/perf/character-calls.mjs --at summit` gives the exact counts. Medium is not a tier in the code: here it is Auto's step 2 (pixel ratio 1, shadows off, ink and MSAA on).

## Draw calls and triangles (measured, exact)

| Players | View | High calls | Triangles |
|---|---|---|---|
| 1 | spawn, alone | 32 | 191,032 |
| 12 | spawn, bots ahead | 77 | 277,928 |
| 12 | summit, study / first / orbit | 147 / 135 / 144 | 328,428 |
| 16 (today's cap) | summit, study / first / orbit | **163** / 151 / 160 | 370,524 |

At 12 players the summit is under D12's 150 by 3. At 16, the room's cap since Release 1, it is over by up to 13 in every view. The 430 to 456 in the 15 December audit is gone.

Each remote house-head costs exactly 4 calls: its shadow, its painted body, its glass and its ink. That is 60 of the 163. Every other object at the summit is already one call per pass (instanced, baked or merged). At 24 players (T122, D12 amended 31 December) the same view would be about 195 (inferred: 163 plus 8 players at 4).

## Tiers at the worst view, 12 players (measured)

Desktop 1280 by 720 at device scale 2; phone 390 by 844 at device scale 3 with touch, emulated on the same GPU. Frame times are uncapped Metal on a production build (`stack.sh`), three 3 second windows each. The phone ran while the desktop page stayed open in the same browser, so its frame times are pessimistic. GPU memory is the bytes the page asked WebGL to allocate (buffers and textures), plus the drawing buffer estimated from its size and MSAA.

| Device | Tier | Calls | Triangles | Canvas | Median / p95 frame | Buffers + textures | Drawing buffer |
|---|---|---|---|---|---|---|---|
| Desktop | High | 145 to 147 | 328k | 1920x1080 | 2.0 / 6.5 ms | 8.7 + 37.5 MB | ~75 MB |
| Desktop | Medium | 114 | 234k | 1280x720 | 2.2 / 4.2 ms | 8.7 + 4.0 MB | ~33 MB |
| Desktop | Low | 68 | 115k | 1280x720 | 1.7 / 2.9 ms | 8.0 + 4.0 MB | ~7 MB |
| Phone | High | 145 to 147 | 328k | 585x1266 | 3.5 / 10.5 ms | 8.7 + 37.5 MB | ~27 MB |
| Phone | Medium | 114 | 233k | 390x844 | 2.9 / 8.4 ms | 8.7 + 4.0 MB | ~12 MB |
| Phone | Low | 67 | 115k | 390x844 | 2.0 / 6.1 ms | 8.0 + 4.0 MB | ~3 MB |

- 33.5 MB of High's 37.5 MB of textures is the 2048 by 2048 shadow map (`SkyAndLight.tsx`); it goes with the shadows (measured: High against Medium).
- On this Mac every tier is 5 to 10 times under a 60 Hz frame at the worst view. On SwiftShader, the weak-GPU stand-in, High drew 3 to 4 fps at 1920 by 1080 and Low 14 to 22 fps, pixel bound as in December (measured, under heavy load; the phone rows did not finish there).
- A real phone was not run. Phones start on Board only (T59), and touch play on the island is T116 (guess: the phone rows above flatter a phone GPU).

## Download (measured)

The first island visit fetches the shell (`index` 615 KB, 196 KB gzipped, 166 KB brotli), the lazy island chunk (1,332 KB, 385 KB gzipped, 322 KB brotli), CSS (96 KB, 20 KB gzipped), fonts (16 KB) and the models (`house-head.glb` 93 KB, kit 33 KB, both meshopt and quantized). About 0.6 MB gzipped in all. The island chunk is three 571 KB, react-three-fiber 163 KB, troika text 100 KB with its helpers, GSAP 69 KB (D22), three-stdlib 69 KB (drei's glTF and Draco loaders), app code about 110 KB.

## The reel's techniques against this baseline

| Technique | State here | Verdict |
|---|---|---|
| Instancing and batching repeated props | Done: every prop kind is one call per pass | Only the house-heads are left (T129) |
| Frustum culling | On by default; the `frustumCulled = false` cases are single instanced draws that move (carried cards, particles, smoke, clouds), the sky dome and the first-person arms; characters cull through `cullBound.ts` | Nothing to gain at the worst view, where everything is in view |
| Level of detail | Triangles are not the limit on this Mac (High at 328k draws in 2 ms) | Skip; T111 owns draw distance for the bigger island |
| Object pooling for particles | Done by T94 (`src/world/fx/pool.ts`); T71 moves T79's effects onto it | Nothing to add |
| Mesh quantization (gltfpack) | Both glTF files already meshopt and quantized (T60) | Nothing to add |
| Tree shaking | The island chunk is lazy since T59; the biggest part is three's own core | Dropping three-stdlib's Draco loader saves a few KB at most; not worth a card |
| Impostors | Horizon islands measured no difference in December | Skip |
| Baked light | Shadows are already a tier lever; the shoreline-foam thread's grounding shade covers the ambient part | Skip for now |
| Trim sheets | The island draws flat colours, no textures beyond text | Not applicable |
| Synthesized sound | Already Web Audio oscillators (`src/app/sound.ts`) | Done |
| Seeded procedural scenery | Already seeded (`mulberry32` in `procedural.ts`) | Done |
| Occlusion culling | Not built into three.js; an open island hides little | Skip |

## Reproduce

`npm run dev:all`, then `node scripts/perf/character-calls.mjs 11 --at summit` and `node scripts/perf/character-calls.mjs 15 --at summit`. Frame times: `scripts/perf/stack.sh` and the worst-view probe T129 commits.
