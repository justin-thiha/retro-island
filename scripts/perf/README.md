# Perf tools

The Release 2 performance audit's harness, run from the repo with nothing outside it. Every output lands in `verify-evidence/perf/` (git-ignored).

1. `scripts/perf/stack.sh` copies HEAD (commit or stash first) to `verify-evidence/perf/scratch`, applies the lever toggles there with `patch.mjs` and `patch2.mjs` (or `LEVERS=diff` for `levers.patch`), builds it with the dev read hooks forced on, and serves the build and a room server. Ctrl-C stops both. The working tree is never patched.
2. `node scripts/perf/measure.mjs '<config JSON>'` measures one config and prints one JSON line: frame times, CPU and GPU ms per frame, draw calls, memory and network. `measure2.mjs` adds `noclick`, first-person bot rows, `dumpGp` and a CPU `profile`.
3. `node scripts/perf/runall.mjs <A|B|C|D> [reps]` (or `runU.mjs <U|V>`, uncapped Metal) runs a phase of configs interleaved across reps and appends to `results-<phase>-<backends>.jsonl`. A phase with any failed run ends `PHASE INCOMPLETE` and exits 1; `agg.mjs` lists the failed rows as `ERR`. `BK=ss` or `BK=mt` limits it to SwiftShader or Metal.
4. `node scripts/perf/agg.mjs verify-evidence/perf/results-*.jsonl` prints a Markdown table: per label, the median of each rep's windows and the spread across reps.

Ports are `scripts/dev-all.mjs`'s for this working directory (`node scripts/perf/env.mjs` prints them); `PERF_APP_PORT` and `PERF_ROOM_PORT` override both the stack and the measurements. Everything binds to 127.0.0.1, so the stack and the measurements run on the same machine.

`levers.patch` is the diff `patch.mjs` then `patch2.mjs` make to a copy of the commit it was cut from; it is the same tree in one file. When it stops applying, regenerate it: copy HEAD to an empty folder, `git init` and commit it, run both patchers on it, `git add -A` and `git diff --cached`.

Backends in a config's `backend`: `swiftshader` (software, anywhere), `metal` and `metalUncapped` (Apple GPUs), and `native` (Chromium's own GPU choice, for a Windows or Linux laptop's integrated graphics).

A weak-laptop run (T97): on the laptop itself, clone the repo, `npm install`, `npx playwright install chromium`, start `scripts/perf/stack.sh`, open the video call, then run 3 and 12 players interleaved with the laptop's backend at a 1920 by 1080 viewport, for example `node scripts/perf/measure.mjs '{"backend":"native","dsf":1,"width":1920,"height":1080,"q":"at=summit","bots":2}'` and the same with `"bots":11`, twice each in alternating order. Record median and 95th percentile frame time (`meanMs`, `p95Ms`), the renderer, the machine and `load1`. `stack.sh` needs a POSIX shell (macOS, Linux, or Git Bash on Windows).

Levers are URL parameters read by `perfFlags.ts`, for example `?at=summit&shadow=0&dpr=1`. `probe-gpu.mjs` prints the renderer, timer-query support and rAF rate each backend gets on this machine.

SwiftShader numbers track machine load (each result records `load1`); compare runs taken back to back.
