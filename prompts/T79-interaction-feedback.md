/poteto-mode Build ticket T79 (Feedback on every interaction) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`, with benchmark-checklist for the draw-call number.
Architect: no. Motions on T94's layer, driven by view changes; the shape is below.
Branch: `t79-feedback` off `main`, after T58, T87 and T94.
Read first: `CLAUDE.md` (D5, design hand-off rule), `tickets.md` sections T79, T58, T87 and T94, `docs/open-decisions.md` D5 (and its amendment on stepped counts), D17 and D22, `docs/research/motion-and-effects.md` sections 1, 2 and 6, `art/motion/motion.json` and `art/motion/fx.json`, `art/island/look.json` station props, T94's motion helper and particle pool, then `src/world/stations/crystal.ts` (the existing flight, `flightsFor`), `src/world/stations/layout.ts`, `src/world/stations/CardBlocks.tsx`, `Towers.tsx`, `fixtures.tsx`, `src/world/Signposts.tsx` and `src/world/Campfire.tsx`.

Context. Every action answers back with a short animation, so remote players see the same moment: a card lands face down at its monolith, a revealed card flips, a pebble drops and settles, a theme's tower grows, a flag unfurls, a signpost topples or is carried uphill, the mood log catches in the fire. Landings carry a small impact from `fx.json`. D22 replaced this ticket's earlier "no new library": authored motions use GSAP and follow motion uses maath, both through T94.

Data shape.

```ts
// src/world/motion/diff.ts, pure and tested
export type MotionKind = 'land' | 'flip' | 'settle' | 'grow' | 'unfurl' | 'topple' | 'carry' | 'catch';
export const MEANINGFUL: ReadonlySet<MotionKind>;   // land, flip, settle: the ones Low keeps
export interface Motion { readonly key: string; readonly kind: MotionKind; readonly delayMs: number }
export function motions(prev: PlayerView | null, next: PlayerView): readonly Motion[];
```

- Each motion starts from a change between two views, as the crystal flight does today. The state change lands first; the motion only eases the drawn object from its old pose to the new one, as a GSAP timeline on T94's clock.
- Sources: `land` from new face-down blocks (`gatherBlocks` in `layout.ts`); `flip` from a block that became a revealed card; `settle` from pebbles; `grow` from towers; `unfurl` from flags; `topple` and `carry` from `previous/mark` statuses (look.json: "a knocked-down post means done"; carried posts go uphill); `catch` from a mood log.
- The reveal follows `motion.json`: flip order by column, and within a column the order the server sent the batch in (already shuffled, with fresh IDs, by D5), one fixed gap shrunk evenly to fit `maxTotalMs`, the tuned flip ease, lift and landing wobble. `delayMs` carries the stagger.
- Impacts: `settle`, `unfurl` and `topple` end with `fx.json`'s landing impact (ring, dust or sparks) from T94's pool. Throwables (T70) and thrown players (T41) reuse it if they exist when this lands; otherwise they pick it up. A thrown player's landing freezes the body for 60 to 100 ms. No camera shake (D22).
- The pebbles that fall when voting closes are T71's (`fx.json`, `tallyCover.pebbles`), and the 600 ms limit does not cover them. This ticket's `settle` is a pebble dropped while voting is open, and it adds `impactPebble` to both.
- Each other motion lasts under 600 ms; a reveal batch stays within `maxTotalMs`. `prev` null (join, reconnect) gives no motions.
- The board shows the same moment as a light highlight on the matching row, one CSS class for 600 ms.
- Gates: T94's helper. Low runs only `MEANINGFUL`, with no particles; reduced motion shows the highlight only.

Files. `src/world/motion/` (diff and tests, plus the per-kind timelines); the station components above read the active motions in their existing `useFrame` or instance writes; the board rows in `src/board/phases/`; the verify feature below.

Out of scope. Sound (T96), camera shake, new props. The crystal flight already exists; leave it.

Verify.

- `npm test`, `npm run typecheck`. Unit tests for `motions`: one motion per change, none on the first view, the right kind per source, durations under 600 ms, the reveal order following the batch's order within each column, identical across two calls with the same view.
- A verify feature, `feedback`, with its doc: two players walk one retro, and the observer's dev hook listing active motions shows each start within one view change and end within 600 ms. Low shows only land, flip and settle with no particles; reduced motion shows none.
- Draw calls: start every motion at once with 11 bots from `scripts/perf/` and read `__renderInfo()`. A motion moves existing instances, so only the impact pool may add calls; record before and after.

      node .claude/skills/verify/scripts/verify.mjs feedback
      node .claude/skills/verify/scripts/verify.mjs feedback --gpu
      node .claude/skills/verify/scripts/verify.mjs quality
      node .claude/skills/verify/scripts/verify.mjs reflections

  The playbook's frame capture applies: the server sends nothing new.

Traps.

- Origin and timing must not point at a writer (D5). Another player's face-down block appears at the next stepped count (every 30 seconds and at each reveal), so its `land` starts then, from above the monolith, never from the writer's position or the composer. Only the writer's own client may arc their own card from the composer, from `myCards`.
- `land` fires on a count change, which is per column. Several new blocks in one step start together; do not stagger them by arrival, which would order them.
- Do not reshuffle the batch on the client with `Math.random` (clients would disagree), and never sort it by anything that could follow write order. Take the server's order as it arrives.
- Instance writes happen in `useLayoutEffect` today (`Campfire.tsx`, and the other station components). Moving them per frame costs CPU at 12 players; touch only the instances with an active motion.
