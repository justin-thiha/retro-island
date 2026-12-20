/poteto-mode Build ticket T97 (Weak-laptop frame time) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. This is a measurement, not a code change.
Branch: `t97-weak-laptop` off `main`.
Read first: `CLAUDE.md`, `tickets.md` sections T97 and T58, `docs/open-decisions.md` D12 and D17, `docs/audits/release-2-performance.md` ("Weak laptop projection (guess)"), `scripts/perf/README.md`, and `docs/build-log/T74.tsv` (its last rows record why this was split out).

Context. T74 built the measuring tools and the Metal baseline, but its weak-laptop run needs hardware a build session does not have, so it moved here on 20 December 2026. T58 tunes its quality tiers against this number, so T58 waits for it.

The run. On a laptop with integrated graphics on a 1080p screen with a video call open, start the stack on that laptop and run `scripts/perf/` against it, as `scripts/perf/README.md` describes. Record High's median and 95th percentile frame time with 3 and 12 players. The maintainer runs this on the laptop or gives the session access to one; if neither is possible, append a `pause` row naming the missing laptop and hand back.

Data shape. One log row per measured configuration in `docs/build-log/T97.tsv`: players, tier, median and 95th percentile frame time in ms, backend and renderer string, machine (CPU, GPU, screen), the call app open, and the one-minute load at start and end.

Files. `docs/audits/release-2-performance.md` (replace the projection with the measured numbers and name the machine) and `docs/build-log/T97.tsv`. `scripts/perf/` only if the run exposes a bug in it.

Out of scope. Any change to frame cost (T60) or quality tiers (T58).

Verify. Follow benchmark-checklist: two interleaved runs, the machine's load, and what limits the frame (CPU or GPU, and which part of the frame). A number without its limiter is not done.

Traps.

- A laptop on battery power or in a low-power mode measures a different machine. Record the power state.
- The call app competes for the GPU. Keep its window visible, as it would be during a retro.
