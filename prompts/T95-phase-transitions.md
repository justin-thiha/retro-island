/poteto-mode Build ticket T95 (Phase transitions and the teleport iris) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`, with benchmark-checklist for the draw-call number.
Architect: no. One cover overlay and one banner, driven by view changes; the shape is below.
Branch: `t89-phase-transitions` off `main`, after T87 and T94.
Read first: `CLAUDE.md`, `tickets.md` sections T95, T87 and T94, `docs/open-decisions.md` D17, D18 (its 18 December amendment) and D22, `docs/research/motion-and-effects.md` section 7, `art/motion/fx.json` (`covers`) and `art/motion/masks/`, T94's motion helper and clock, then `src/app/App.tsx` (the `data-fade` overlay), `src/world/player/Player.tsx` and `controller.ts` (how the fade alpha is driven today), `src/world/teleport.ts`, `src/world/World.tsx` (`onTeleport`), `src/world/Beacon.tsx` and `src/board/Board.tsx` (its phase-change effect).

Context. A phase change is a beat everyone shares. D22 gives a full cover only to the three big ones (the retro starting as it first leaves context, entering vote, the finish) and a banner, a beacon pulse and a sting to the rest, and replaces the gather's black fade with a per-player iris. Players never lose control under any of it, and the camera never moves.

Data shape.

```ts
// src/world/transitions.ts, pure and tested
export type Transition = { kind: 'cover'; mask: 'context' | 'vote' | 'finish' } | { kind: 'banner'; phase: Phase };
export function transition(prev: PlayerView | null, next: PlayerView): Transition | null;
//   null when prev is null (join, reconnect) or the phase did not change
//   cover for first leaving context, entering vote, and finish; banner for every other phase change
export function iris(elapsedMs: number, cover: CoverTiming): number; // 0 to 1, replaces teleportAlpha
```

- The cover is one full-screen quad (or the existing overlay as a canvas) with the mask shader from the research doc: `uProgress`, `uMask`, `uSoftness`, a stepped edge, timings from `fx.json`. It plays from the view change: in, hold, out. Phase-specific world changes (beacon, sea) happen under it.
- The iris is centred on the player's screen position and uses the `teleport` cover from `fx.json`. It replaces `teleportAlpha` for gathers only; the sea respawn and whirlpool dive keep their fades.
- The banner names the new phase in text, in the world's HUD and on the board, for about 2 seconds. The board shows the banner only, never a cover (D22).
- Gates: T94's `coverMode`: Low and reduced motion turn a cover or iris into a 150 ms fade. Transitions are not an extra, so the extras switch never hides them (D18 amendment).

Files. `src/world/transitions.ts` and test; a cover component mounted beside the `data-fade` overlay in `src/app/App.tsx`; `src/world/teleport.ts` (iris timing) and `Player.tsx`; a banner component for the HUD and `src/board/`; the beacon pulse in `Beacon.tsx`; the verify feature below.

Out of scope. Sound (T96 plays its stings on the same transitions). Camera moves of any kind. Covers on the other phase changes.

Verify.

- `npm test`, `npm run typecheck`. Unit tests for `transition`: the right kind for every phase pair, none on the first view, none when the phase is unchanged; `iris` starts at 0, reaches full cover, and ends at 0 within the `fx.json` timing.
- A verify feature, `transitions`, with its doc: the facilitator advances through every phase with a second player walking and typing; the second player's position keeps changing and a typed draft survives under each cover; a cover plays only for the start, vote and finish; a reloaded page mid-retro shows none; `?quality=low` and emulated reduced motion show a 150 ms fade; a gather shows the iris.
- Draw calls: during a cover, `__renderInfo()` shows at most one extra draw over the same frame without it; record it.

      node .claude/skills/verify/scripts/verify.mjs transitions
      node .claude/skills/verify/scripts/verify.mjs transitions --gpu
      node .claude/skills/verify/scripts/verify.mjs lifecycle
      node .claude/skills/verify/scripts/verify.mjs quality

Traps.

- Never block input: the cover sits above the canvas with `pointer-events: none`, and keyboard focus stays where it was.
- A cover is one flash pair. If the facilitator steps phases quickly, queue or drop covers so no more than one plays a second (WCAG 2.3.1).
- `InkHull` owns the frame. Draw the cover as an overlay, not a postprocessing pass; there is no composer to add it to.
- Load the masks with `NoColorSpace`, and correct for aspect, or the shapes stretch on wide screens.
