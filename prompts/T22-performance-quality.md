/poteto-mode Build ticket T22 (Performance budget and automatic quality) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t22-performance` off `main`.
Read first: `CLAUDE.md`, `tickets.md` section T22, `docs/open-decisions.md` D12, then `src/world/` and `server/`.

Context. The weakest work laptop will run this alongside a video call. The fallback must kick in by itself; nobody will open a settings menu mid-retro.

Shape.

- `scripts/bots.mjs`: a Node script that joins a room with N bot players over `partysocket` and walks them between stations at 10 Hz. No rendering. T25 reuses it, so give it flags for room link, count and duration.
- Quality: drei's `PerformanceMonitor` drives a quality level in the world store. Step one turns shadows off; step two lowers the pixel ratio from 1.5 to 1; board mode stays the last resort. Pixel ratio is capped at 1.5 from the start. A small toast says when quality drops.
- Fix what measurement shows, in the order the numbers rank it: instancing gaps, extra lights, overdraw.

Explain the number. Measure frame time over 30 seconds with 11 bots in the room and the browser recording, on my machine and with Chromium's CPU throttling at 4x as a stand-in for a weak laptop. Report the median and the 95th percentile, what limits them, and the draw calls and triangles from `renderer.info`. Do not report a speedup without both before and after numbers from the same setup.

Verify. The before and after numbers, a screenshot of the throttled run after the automatic drop, and the bot script's own output showing 11 players connected.
