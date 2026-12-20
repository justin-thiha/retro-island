/poteto-mode Build ticket T94 (Motion foundation) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`, with benchmark-checklist for the idle numbers.
Architect: yes, briefly. Three small shared modules that four tickets will build on; sketch their signatures before writing them.
Branch: `t88-motion-foundation` off `main`, after T58.
Read first: `CLAUDE.md`, `tickets.md` sections T94, T58, T68, T71, T79 and T95, `docs/open-decisions.md` D12, D17 and D22, `docs/research/motion-and-effects.md` section 5, T58's `src/app/quality.ts`, then `src/app/App.tsx` (the `Canvas` and the `data-fade` overlay), `src/app/settings.ts` and `SettingsPanel.tsx`, `src/world/ShaderWarmup.tsx`, `src/world/look/InkHull.tsx` (the `NO_INK` and `INK_ONLY` layers and the priority-1 frame callback), `src/world/look/toon.ts`, `src/world/character/HouseHead.tsx` (the chimney puff pool, the pattern to replace later) and `src/world/NotesSheet.tsx` (lines 59 and 60, the only reduced-motion check today).

Context. D22 brings animation libraries back and sets the tiers and anonymity rules for every effect. T68, T71, T79 and T95 all need the same three things: a clock for authored motion, one answer to "may this run?", and a cheap particle pool. Build them once here, with nothing visible yet.

Data shape.

```ts
// src/app/motion.ts, pure where it can be, tested
export type FxTier = 'high' | 'medium' | 'low';
export function fxTier(quality: Quality): FxTier;                // Quality: whatever T58 names its tier-and-step type
export function reducedMotion(): boolean;                        // OS setting OR the new setting
export function particleScale(tier: FxTier, reduced: boolean): number; // 1, 0.5, 0
export function coverMode(tier: FxTier, reduced: boolean): 'cover' | 'fade';
export function useMotionGate(): { tier: FxTier; reduced: boolean };

// src/world/motion/clock.tsx: GSAP's ticker driven from R3F's frame loop
//   gsap.ticker.remove(gsap.updateRoot) once; in useFrame, gsap.updateRoot(clock.elapsedTime)

// src/world/fx/pool.ts: one InstancedMesh (or Points) per material
export interface Pool { spawn(n: number, init: (i: number) => void): void; readonly material: THREE.Material }
export function createPool(opts: { max: number; geometry: THREE.BufferGeometry; material: THREE.Material; layer: 'ink' | 'noInk' }): Pool;
```

- Dead instances sit at scale 0; a free list recycles slots; positions advance in the vertex shader from a spawn time and velocity attribute where possible, so the CPU cost per frame is near zero.
- Every pool material registers with `ShaderWarmup` so it compiles before the first frame.
- A new setting, "Reduce motion", beside the existing ones; on by default when the OS asks for reduced motion.
- canvas-confetti is added and wrapped in one board helper with `disableForReducedMotion`; nothing calls it yet.

Files. `package.json` (`gsap`, `@gsap/react`, `canvas-confetti` and its types); `src/app/motion.ts` and test; `src/world/motion/clock.tsx` mounted inside the `Canvas`; `src/world/fx/pool.ts` and test; `src/board/confetti.ts`; `src/app/settings.ts` and `SettingsPanel.tsx`; `src/world/NotesSheet.tsx` switched to the shared helper; `src/world/ShaderWarmup.tsx`.

Out of scope. Any visible effect, motion or transition (T71, T79, T95). Sound (T96). three.quarks (T87 decides it).

Verify.

- `npm test`, `npm run typecheck`, `npm run build`. Unit tests: `fxTier` for every quality step, `particleScale` and `coverMode` for every tier with and without reduced motion, the pool's free list never hands out a live slot and never grows past `max`.
- GSAP follows R3F: a dev check that a 1-second GSAP tween takes 1 second at 60 Hz and at Low's 30 Hz, and does not advance while the canvas frame loop is stopped.
- Idle cost with the layer mounted and nothing playing: `__renderInfo()` draw calls unchanged and idle frame time within noise of `main`, with 11 bots from `scripts/perf/`; record before and after.

      node .claude/skills/verify/scripts/verify.mjs settings
      node .claude/skills/verify/scripts/verify.mjs quality
      node .claude/skills/verify/scripts/verify.mjs frame-rate

Traps.

- `InkHull` renders the frame itself from a priority-1 callback. Mount the GSAP clock at a lower priority so tweens update before the frame is drawn, and put glow pools on `NO_INK` or the hull pass will outline them and add calls.
- A pool with a mesh per particle (like the chimney puffs today) costs a draw call each. Everything new is instanced.
- GSAP's licence is Webflow's no-charge standard licence, not OSI open source; D22 accepted it. Check `npm view gsap license` and the licence page once at install, and stop if the terms have changed.
