# Perf tools

The Release 2 performance audit's harness, run from the repo with nothing outside it. Every output lands in `verify-evidence/perf/` (git-ignored).

1. `scripts/perf/stack.sh` copies HEAD (commit or stash first) to `verify-evidence/perf/scratch`, applies the toggles for levers no tier has there with `patch.mjs` and `patch2.mjs` (or `LEVERS=diff` for `levers.patch`), builds it with the dev read hooks forced on, and serves the build and a room server. Ctrl-C stops both. The working tree is never patched.
2. `node scripts/perf/measure.mjs '<config JSON>'` measures one config and prints one JSON line: frame times, CPU and GPU ms per frame, draw calls, program switches, memory and network. `switches` counts GL `useProgram` calls a frame; `resolves` counts how often three.js re-resolves a material's program, which happens when one material serves two mesh types. `measure2.mjs` adds `noclick`, first-person bot rows, `dumpGp` and a CPU `profile`.
3. `node scripts/perf/runall.mjs <A|B|C|D> [reps]` (or `runU.mjs <U|V>`, uncapped Metal) runs a phase of configs interleaved across reps and appends to `results-<phase>-<backends>.jsonl`. A phase with any failed run ends `PHASE INCOMPLETE` and exits 1; `agg.mjs` lists the failed rows as `ERR`. `BK=ss` or `BK=mt` limits it to SwiftShader or Metal.
4. `node scripts/perf/agg.mjs verify-evidence/perf/results-*.jsonl` prints a Markdown table: per label, the median of each rep's windows and the spread across reps.

Ports are `scripts/dev-all.mjs`'s for this working directory (`node scripts/perf/env.mjs` prints them); `PERF_APP_PORT` and `PERF_ROOM_PORT` override both the stack and the measurements. Everything binds to 127.0.0.1, so the stack and the measurements run on the same machine.

`levers.patch` is the diff `patch.mjs` then `patch2.mjs` make to a copy of the commit it was cut from; it is the same tree in one file. When it stops applying, regenerate it: copy HEAD to an empty folder, `git init` and commit it, run both patchers on it, `git add -A` and `git diff --cached`.

Backends in a config's `backend`: `swiftshader` (software, anywhere), `metal` and `metalUncapped` (Apple GPUs), and `native` (Chromium's own GPU choice, for a Windows or Linux laptop's integrated graphics). `measure.mjs` also takes `args`, a list of extra Chromium flags. A laptop with two graphics cards may default to the separate one: add `"args":["--force_low_power_gpu"]` and check that the printed renderer names the integrated GPU.

A weak-laptop run (T97): on the laptop itself, clone the repo, `npm install`, `npx playwright install chromium`, start `scripts/perf/stack.sh`, open the video call, then run 3 and 12 players interleaved with the laptop's backend at a 1920 by 1080 viewport, for example `node scripts/perf/measure.mjs '{"backend":"native","dsf":1,"width":1920,"height":1080,"q":"at=summit","bots":2}'` and the same with `"bots":11`, twice each in alternating order. Record median, mean and 95th percentile frame time (`p50Ms` in each window, `meanMs`, `p95Ms`), the renderer, the machine and `load1` (always 0 on Windows, so sample the load another way there). `stack.sh` needs a POSIX shell (macOS, Linux, or Git Bash on Windows).

`node scripts/perf/character-calls.mjs [bots,bots,...] [--shots <dir>]` runs against `npm run dev:all`, not the perf stack: it prints the draw calls by pass for each room size with the other players ahead of the camera, behind it, and in a row that runs off both edges of the view. Counts are exact, so one run is enough and machine load does not matter.

`node scripts/perf/character-calls.mjs 11 --at summit [--shots <dir>]` measures the summit instead (issue 133), in about a minute. It first plays a retro through every station to Agree actions with a full set of outcomes (`retro.mjs`: 40, the room's cap, as 16 planted flags, 8 draft flags and 16 lanterns, half the flags experiments), then prints three views of it with twelve players: the look-dev framing (`study`), first person back down the trail (`first`) and the same in orbit view (`orbit`). It measures them again with authors revealed. Each row breaks one frame down by object as `[shadow, scene, ink]` calls. The total is the renderer's own; a mesh added mid-frame is counted with the one drawn before it. Arrival spots are random, so the player's own flag adds 2 calls in some runs.

`node scripts/perf/stills.mjs <dir> <room.json>` shoots ten fixed views of that island on a frozen clock, and `--compare <dir> <dir>` counts the pixels two builds differ by. Run it once on each build with the same room file while `npm run dev:all` serves them in turn.

`node scripts/perf/load.mjs <label>=<built folder> ...` measures what a first visit in Board only downloads and when it first paints, on a bare and on a slow line, one build against another (T59). It needs no stack.

`node scripts/perf/tiers.mjs <metalUncapped|swiftshaderUncapped> [reps] [--size 2560x1440]` measures High against Low with 12 players, interleaved and reversed across reps (T58). `--levers` measures each automatic step's lever alone. `--before <app port>:<room port>` adds an older build that has the tiers (T58 or later), served by that checkout's own `stack.sh` on those ports and asked the same queries. It lifts Low's 30 Hz cap (`hz=0`), so it measures what a frame costs. The size matters: at 1280 by 720 this Mac is bound by its main thread, and at 2560 by 1440 by pixels.

The levers a quality tier uses are the app's own switches, read in a build with the dev hooks on (`perfOverrides` in `src/app/quality.ts`): `dpr=<n>`, `aa=0`, `shadow=0`, `ink=0`, `smoke=0`, `tags=0` (one overlay for every tag; it used to hide them) and `hz=0`, over `quality=high` or `quality=low`. Every perf tool runs on High unless its query names a tier, because on Auto a slow backend would change tier in the middle of a run.

The other levers exist only in the scratch build, read by `perfFlags.ts`, for example `?at=summit&smap=512`. `probe-gpu.mjs` prints the renderer, timer-query support and rAF rate each backend gets on this machine.

SwiftShader numbers track machine load (each result records `load1`); compare runs taken back to back.
