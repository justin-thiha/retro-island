# Release 2 performance audit: baseline and lever map

Run on 15 December 2026 against `fa38b63` (origin/main), a production build with the dev hooks forced on, `vite preview` and `wrangler dev`. One page rendered (the facilitator); every other player was a raw WebSocket bot sending positions at 10 Hz in view of the camera. Each config ran twice, interleaved and reversed, in four 3 second windows after a 2.5 second settle. Every run recorded zero page and console errors.

Labels: **measured** (a run produced it), **inferred** (arithmetic or code reading on a measurement), **guess** (no run behind it).

## Backends and their limits

| Name | What it is | Use it for |
|---|---|---|
| Metal, capped | ANGLE Metal on an M4, device scale 2, vsync on | Draw calls, triangles, large GPU effects only (clock scaling skews small ones) |
| Metal, uncapped | The same with vsync and the frame limit off; first person only, because canvas clicks hang | Throughput. The most reliable lever comparison |
| SwiftShader | Software GL at 1280 by 720, the verify skill's flags | A stand-in for a weak GPU bound by pixels. Up to 30% run to run noise on a loaded machine, so only larger effects count |

The GPU timer misses the MSAA resolve and compositing, so for fill cost trust uncapped frame rate over GPU milliseconds. The machine ran other test suites and a video call throughout.

## Headline

1. None of D12's budget is built: no pixel ratio cap (Retina renders at 2x), no frame-time monitor, no quality state (measured, code).
2. Draw calls are 89 to 105 alone, 151 to 166 with 3 players and 430 to 456 with 12, against D12's 150. Each remote player adds 31 (measured).
3. The frame is bound by pixels first. Uncapped Metal: pixel ratio 2 to 1 gives +114% frame rate, MSAA off +88%, shadows off +14%. SwiftShader: MSAA off +62%, shadows off +34% (measured).
4. With 12 players the main thread becomes the limit, and a third of it is three.js switching shader programs on almost every draw (about 133 switches a frame against 22 alone). Cause: one house-head material serves both skinned and plain meshes, and one cached toon material serves both instanced and plain meshes, so the shared depth material flips variant every draw (measured with an instrumented build). The fix costs nothing visually.
5. A combined low tier (pixel ratio 1, MSAA off, shadows off, ink off) is 3.0x faster on uncapped Metal (225 to 681 fps) and 3.3x on SwiftShader (12 to 39 fps), with calls 151 to 59 (measured, 3 players). Adding smoke off, one name-tag overlay and character culling gives 3.2x at 12 players, calls 430 to about 120 (measured).
6. Network is not a limit: 2.7 KB/s per client with 3 players, 9.7 KB/s with 12, no decode code in the profile's top 40 (measured).

## Ranked levers

Uncapped Metal at 3 players unless stated, against 225 fps.

| Rank | Lever | Measured saving | Visual cost | Ticket |
|---|---|---|---|---|
| 1 | Pixel ratio 1 (from 2) | +114%; 1.5 alone gives +47% | Softer on Retina | T60 (cap 1.5), T58 (step to 1) |
| 2 | MSAA off | +88%; SwiftShader +62% | Jagged edges. Creation-time only, so it applies at the next load | T58 |
| 3 | Program switching fix | About a third of main-thread time at 12 players | None | T60 |
| 4 | Shadows off | +14%; SwiftShader +34% | Flatter island; one recompile at the switch unless prewarmed | T58 |
| 5 | One name-tag overlay instead of a drei `Html` per player | +17% at 12 players, nothing at 3 | None if replaced | T58 |
| 6 | Chimney smoke off | +14% at 12 players, nothing at 3 | A charm detail | T58 |
| 7 | Ink off | +13% at 12 players, nothing measurable at 3 | The art direction | T58, last step |
| 8 | Character frustum culling | +8% at 12 players, inconclusive | None | Optional in T58 |
| None | Horizon islands, sea, clouds, scatter, stations, the aim ray, shadow map size, shadows every Nth frame | No difference on any backend | | Do not build |

## The step-down order

D12 said shadows first, then pixel ratio. The data reverses it, and D17 now records the measured order: cap pixel ratio at 1.5 everywhere, then 1.5 to 1, then shadows, then smoke and tags in rooms above about 6 players, then ink, then offer Board only. MSAA carries to the next load. Never step back up within a session.

A 30 Hz frame loop for Low (`frameloop="demand"` with a 30 Hz invalidate) halves render work by construction while a video call shares the GPU (inferred, not measured).

## Bundle and first frame

- One JavaScript chunk of 1,584 KB (462 KB gzipped): three 581 KB, app 225 KB, react-dom 203 KB, react-three-fiber 163 KB, troika 74 KB, three-stdlib 69 KB (measured from the sourcemap). T59 splits the world out.
- `house-head.glb` is 433 KB uncompressed, unlike the eight kit models (33 KB together, meshopt). T60 compresses it.
- Join click to first frame: 250 to 480 ms on the M4, 2.0 to 3.2 s on SwiftShader, almost all shader compile in the warmup (measured). A weak Windows laptop may sit near the slow end (guess).

## Other per-frame costs found in code

The local body's animation mixer keeps running while hidden in first person; `skyAt` allocates about 11 objects a frame; the hover preview subscribes to the whole aim and re-renders while walking toward an interactable (code reading, not measured). T60 fixes them.

## Weak laptop projection (guess)

An Intel UHD 620 class GPU at a tenth of the M4's throughput on a 1080p screen: about 25 to 30 ms of GPU a frame today, at the 33 ms floor before a video call takes its share, and about 10 to 15 ms in the low tier. Only a run on a real laptop of that class settles this. The maintainer waived that run on 28 December 2026 (T97), because most laptops the game is expected to run on are MacBooks like the maintainer's, so this stays a guess.

### Recent integrated graphics, during a call (measured)

Run on 28 December 2026 for T97 at `cead501`, before #138 cut the scenery's draw calls. This is not a weak laptop, so it does not settle the projection above.

- **Machine:** ASUS ROG Flow Z13, i9-13900H, 16 GB, on its Intel Iris Xe graphics (`ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x0000A7A0) Direct3D11 vs_5_0 ps_5_0, D3D11)`), Windows 11, plugged in on Best performance, 165 Hz screen. The game ran headless at 1920 by 1080, device scale 1.
- **Call:** a live Zoom meeting sharing its screen. The camera was not confirmed to be on, and traffic was too low for camera video for most of the runs.
- **Load:** 13% to 32% of the CPU and 12% to 15% of the Intel GPU's 3D engine, sampled before and after each run.

High, four runs in the order 3, 12, 12, 3 players, each value the median of four 4 second windows, in ms:

| Players | Median frame | Mean frame | p95 frame | CPU | GPU |
|---|---|---|---|---|---|
| 3 | 6.1, 6.1 | 7.0, 7.2 | 12.2, 12.3 | 2.5, 2.6 | 3.2, 3.2 |
| 12 | 6.2, 6.3 | 9.0, 9.4 | 18.2, 18.2 | 3.8, 4.0 | 3.6, 3.8 |

At 165 Hz a refresh is about 6.1 ms. With 3 players the refresh sets the median frame, though p95 still misses one. With 12 players the work no longer fits every refresh, so the mean is the honest figure and the median only shows the refresh step. With the cap removed and 12 players, the main thread is 97% busy and looks like the limit, at a median of 7.1 to 7.3 ms. In single uncapped runs, shadows off gave 3.8 ms, half resolution each way 5.6 ms, other players hidden 5.7 ms and ink off 6.2 ms. Some of that CPU time may be waiting on the GPU, since lowering the resolution also cut it.

Shadows saved more than resolution here, the reverse of the M4's step-down order in D17. One run per lever on one machine does not overturn that order, but T58 should check it.

## Reproduce

T74 commits the harness as `scripts/perf/`: lever flags read from URL parameters, the bot driver, the interleaved runner (vsync and uncapped) and the table printer. Compare old against new by running the same phase on both builds back to back on a quiet machine: uncapped Metal and SwiftShader frame rate first, draw calls second.
