/poteto-mode Build ticket T74 (Green verify baseline on a real GPU) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t74-gpu-baseline` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T74 and the Release 2 gates table, `docs/open-decisions.md` D12 and D17, `docs/audits/release-2-performance.md` (backends table and "Weak laptop projection"), `.claude/skills/verify/SKILL.md`, `.claude/skills/verify/features/README.md`, and the build logs that recorded the known failures: `docs/build-log/T50.tsv` and `docs/build-log/T54.tsv`.

Context. T74 is one of the four conditions of gate R1, and every later Release 2 ticket compares its verify run against this baseline. Today every feature runs only on SwiftShader, where frame rate and walk timing mean little, and several features fail on an unchanged base.

Data shape.

- One browser launch helper in `.claude/skills/verify/scripts/verify.mjs`. Today `GL_ARGS` (line 16) is passed at 26 separate `chromium.launch` sites (for example lines 126, 470 and 684). Route every launch through one function that reads a `--gpu` flag from the command line: without it, the SwiftShader flags as now; with it, ANGLE on Metal (`--use-angle=metal --ignore-gpu-blocklist`, the flags the performance audit's Metal backend used) or headed Chromium if Metal headless will not create a context. `main` (line 7409) parses the flag next to `--url`.
- `verify-evidence/baseline.json` (the folder is already git-ignored): one entry per feature and backend, `{ feature, backend: 'swiftshader' | 'gpu', verdict: 'pass' | 'fail' | 'explained', ms, commit, evidence }`, written by `verify.mjs all`. `commit` is `git rev-parse HEAD` at the run.
- Each feature doc under `.claude/skills/verify/features/` says whether it needs the GPU, SwiftShader or either, and `features/README.md` gains that column. The README table also lacks rows for `flags`, `grab`, `throw-players`, `egg-weapons` and `camera-ink`, which `FEATURES` (lines 7343 to 7380) runs; add them.

The walker. `approach` (lines 3226 to 3240) walks in timed taps and lengthens a tap that did not move. Change it, and the other tap walkers (the helper at line 3742, `walkToPlate` at line 6234, the walker at line 6722), to hold the key until `window.__player.position()` has changed by a set distance or a deadline passes, so a slow frame cannot turn a tap into no movement.

The known failures. Fix or explain each in its feature doc: the `facilitator-dock` hang after reclaim, `frame-rate` (T54's log records it failing identically on its base under heavy 2560 by 1440 frames), the fifth draw call `finish` counts against the printout's budget of 4 (verify.mjs lines 5157 to 5170), and the approach walker stalling under load. An explanation names the cause and the condition under which the check is meaningful; "flaky" is not an explanation.

The measuring tools. Copy the performance audit's tools (the maintainer gives their path in the kickoff; they are not in the repo yet) into `scripts/perf/` and commit them: `measure.mjs`, `measure2.mjs`, `runall.mjs`, `runU.mjs`, `agg.mjs`, `stack.sh`, `perfFlags.ts`, `levers.patch`, `patch.mjs` and `patch2.mjs`. Adapt them as you copy: take the app and room URLs from `scripts/dev-all.mjs`'s ports or arguments instead of the fixed 47311 and 47312, read the palette from the repo's own `src/net/protocol.ts` instead of `../../perf-wt`, build and write results under `verify-evidence/perf/` (git-ignored), and leave no local path in any of them. `levers.patch` applies to a scratch copy, never the working tree. From here on T60 and T58 run from this folder, with nothing outside the repo.

The weak-laptop run. The last checkbox needs a laptop with integrated graphics on a 1080p screen with a video call open. Use `scripts/perf/`, pointed at the laptop's stack, and record High's frame time with 3 and 12 players. If no such laptop is available to this session, finish everything else, append a `pause` row naming this step, and hand it back.

Files. `scripts/perf/`, `.claude/skills/verify/scripts/verify.mjs`, `.claude/skills/verify/SKILL.md`, `.claude/skills/verify/features/*.md`, and app code only where a known failure turns out to be an app bug.

Out of scope. Any change to frame cost (T60) or quality tiers (T58). Removing `egg-weapons` (T55 does that; if T55's client half merges first, rebase and drop its rows).

Verify.

    node .claude/skills/verify/scripts/verify.mjs all
    node .claude/skills/verify/scripts/verify.mjs all --gpu

Both runs end with every feature `PASS` or marked explained in its doc, and `verify-evidence/baseline.json` holds both runs at the same commit. Record the baseline path, the commit and the weak-laptop numbers (median and 95th percentile frame time, players, backend, machine) in log rows. Follow benchmark-checklist for the laptop numbers: two interleaved runs, the machine's load, and what limits the frame.

Traps.

- `lifecycle` takes about two minutes and restarts its own stack; run `all` on a quiet machine, because SwiftShader timing tracks machine load.
- A check that passes only on the GPU is not green on SwiftShader. Say which backend each check needs instead of loosening a threshold until both pass.
- Metal canvas clicks hung in the performance audit's uncapped runs ("first person only, because canvas clicks hang"). If pointer lock fails under `--gpu`, fall back to headed Chromium for that feature and say so in its doc.
