/poteto-mode Build ticket T71 (Celebrations) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`, with benchmark-checklist for the draw-call number.
Architect: no. Client only: four effects driven by state every client already holds, on T94's layer.
Branch: `t71-celebrations` off `main`, after T67, T58, T87 and T94.
Read first: `CLAUDE.md` (design hand-off rule), `tickets.md` sections T71, T67, T58, T87 and T94, `docs/open-decisions.md` D5, D12, D17, D18 and D22, `docs/research/motion-and-effects.md` sections 6 and 4, `art/motion/fx.json` (from T87), T94's motion helper and particle pool, T58's `src/app/quality.ts`, then `src/retro/project.ts` (`PlayerView`), `src/world/Campfire.tsx`, `src/world/look/Flame.tsx`, `src/world/stations/Towers.tsx` and `src/world/stations/fixtures.tsx` (`Summit`).

Context. Short shared moments at the retro's beats: confetti when cards are revealed (in the world, and on the board through canvas-confetti), sparks from the campfire when the mood check closes, the tally cover over the vote station shattering when voting closes, and fireworks over the summit at the finish. They sit behind T67's `celebrations` extra and are early in the cut order. Every number (counts, lifetimes, colours, timings per tier) comes from `fx.json`; do not tune in code.

Data shape. No new message and no new state: each effect fires on a change in `PlayerView`.

```ts
// src/world/celebrations.ts, pure and tested
export type Beat = 'reveal' | 'moods' | 'votes' | 'finish';
export function beats(prev: PlayerView | null, next: PlayerView): readonly Beat[];
//   reveal: next.batches > prev.batches
//   moods:  prev.mood.kind === 'open' && next.mood.kind === 'closed'
//   votes:  voting was open in prev and closed in next (read the field T13 set for voting/close)
//   finish: prev.finish === null && next.finish !== null
```

- `prev` is null on the first view after a join or reconnect, and `beats(null, view)` is empty. A late joiner or a refresh never replays a beat.
- Each world effect is one draw from T94's pool, under 3 seconds, then its instances return to the pool.
- The tally cover is a new prop at the vote station, built to T87's spec and reference render. It stands while voting is open. On `votes` its pre-fractured chunks freeze for 60 to 100 ms, launch under gravity and shrink to nothing (no fade, so outlines stay clean), and then the pebbles fall one at a time on every tower at once, by `fx.json`'s `tallyCover.pebbles`. This replaces T13's single drop in `Towers.tsx`, which moves the whole mesh. They fall by the same times in Low and with `celebrations` off, and are simply there under reduced motion. The camera never moves. With `celebrations` off, or in Low, or under reduced motion, the cover simply disappears.
- Gates: the `celebrations` extra, and T94's helper for the tier (Medium halves particles, Low runs none) and reduced motion.
- Colours are palette roles from `art/island/look.json`. Any new role goes there first, through `art/island/lab.html`.

Files. `src/world/celebrations.ts` and test; one component per effect (or one with modes) mounted from `src/world/World.tsx`; the tally cover beside the towers; the campfire and summit positions from `src/world/stations/station.ts` (`SPOTS`); a small board confetti call on the same beats; the verify feature below.

Out of scope. Sound (T96 adds stings on these beats). Any beat not listed. Board animation other than confetti.

Verify.

- `npm test`, `npm run typecheck`. Unit tests for `beats`: each beat fires once, a reconnect fires none, a second batch fires a second reveal.
- A verify feature, `celebrations`, with its doc: drive reveal, mood close, voting close and finish; assert each effect starts and ends within 3 seconds, that the pebbles on one tower land one after another, that the tally cover is gone after voting closes, that no particles mount under `?quality=low`, under emulated reduced motion, or with `celebrations` off, and that a page reloaded after the finish shows no fireworks.
- Draw calls: with 11 bots from `scripts/perf/`, read `__renderInfo()` during each effect. Hold each effect to at most two extra draw calls over the same frame without it, and record the before and after numbers.

      node .claude/skills/verify/scripts/verify.mjs celebrations
      node .claude/skills/verify/scripts/verify.mjs celebrations --gpu
      node .claude/skills/verify/scripts/verify.mjs quality
      node .claude/skills/verify/scripts/verify.mjs voting
      node .claude/skills/verify/scripts/verify.mjs finish

Traps.

- `batches` changes for everyone at once, so confetti says nothing about who wrote what. Do not fire on `myCards` or `pending`: either would mark a writer's moment on their own screen, which a screen share would show (D5).
- Shaders compile on first use. Use T94's prewarm for every new material, including the tally cover's chunks, or the first beat stalls a frame on a weak machine.
- `finish` already plays the printout feed at the summit (`ANIMATE_FEED`, `src/world/printout.ts`). Keep the fireworks clear of the sheet so the notes stay readable.
- Additive blending burns to white on the pastel island. Keep it to flame and spark cores, as `fx.json` says.
