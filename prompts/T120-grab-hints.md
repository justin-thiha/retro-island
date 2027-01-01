/poteto-mode Build ticket T120 (Grab hints on what you aim at and hold) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no. One pure function decides what G would do, and the key and the hint both read it; the shape is below.
Branch: `t120-grab-hints` off `main`, after T70 and T76.
Read first: `CLAUDE.md` (no em-dashes in UI copy), `tickets.md` sections T120, T70 and T76, then `src/world/toys/GrabKeys.tsx`, `src/world/toys/intent.ts`, `src/world/toys/bodies.ts`, `src/app/clientStore.ts` (`setAim` and `setCarry`, lines 124 to 135), `src/app/ControlsHint.tsx`, `src/app/controls.ts`, `src/app/StationPrompt.tsx` (lines 72 to 106), `src/app/hud/hover-preview.css`, and the verify features `throwables`, `grab`, `throw-players` and `controls-hint`.

Context. G is only learnable from the `?` panel or the README. `StationPrompt` covers stops, voting and the finished notes, never toys. The corner hint names G only while you carry a teammate (`CARRY_CONTROLS`). A card's hover preview shows its text, not that G grabs it.

Data shape.

```ts
// src/world/toys/intent.ts: what G does right now. GrabKeys sends it, the hint words it.
export type GAction =
  | GrabIntent // grab, place, drop
  | { readonly kind: 'grabPlayer'; readonly id: PlayerId }
  | { readonly kind: 'setDownPlayer'; readonly id: PlayerId };
export function gAction(/* view, extras, carried, mine, top, aim, body, station, now */): GAction | null;

// src/app/clientStore.ts: what the HUD draws. Written only when it changes.
export type GrabHint =
  | { readonly at: 'aim'; readonly kind: 'ball' | 'plane' | 'card' }
  | { readonly at: 'aim'; readonly kind: 'player'; readonly name: string }
  | { readonly at: 'held'; readonly crystal: boolean };
```

- Move the whole decision out of the G handler (`GrabKeys.tsx` lines 75 to 94): the stack on your head first, then the nearer of body or toy, then `grabIntent`, then the kind's extra. The handler keeps only the sends, including `grabFromCrate` when the aim is the crate.
- `gAction` returns null for a toy the carry table blocks (`blocksGrab`, `src/toys/model.ts`), so the hint goes as soon as someone else holds it.
- Player aim is computed only inside the keydown handler today (`playerInSight`, lines 56 to 63). The hint needs it while aiming, so run it in a `useFrame` in `GrabKeys`, which is mounted after `AimRay` (`src/world/World.tsx` lines 499 and 500). Skip the player check when `throwPlayers` is off.
- The frame loop sets the store through a setter that compares first, as `setAim` and `setCarry` do, so the HUD does not render every frame. Compare what is drawn, not distances.
- The pickup line needs what `ready()` needs (lines 42 to 51): extras present, camera not away, `movementEnabled`. The held lines do not: like the carried-teammate lines, they stay while you hold something.
- Show no held lines while `carry === 'carrying'`: G and the click then act on the top of your stack, not on what you hold. A carried player holding a toy gets both the wriggle line and the held lines.
- Keys come from `ALL_CONTROLS` through `keysOf` (`controls.ts`): `grab` and `throw`, no new literals. The crystal line uses the `grab` key with its own action text; `place-card` has "G at the crystal" as its keys, which is not a key cap.
- A held line is not a `Control`: it never goes through `markUsed` or `USED_CONTROLS_KEY`.

Files. `src/world/toys/intent.ts` and `intent.test.ts`; `src/world/toys/GrabKeys.tsx`; `src/app/clientStore.ts`; `src/app/controls.ts` and `controls.test.ts`; `src/app/ControlsHint.tsx`; a `src/app/GrabHint.tsx` mounted in `src/app/App.tsx`; `.claude/skills/verify/scripts/verify.mjs` and the four feature docs.

Out of scope. Touch controls (T116 owns those). Rebinding keys. Outlines or glows on aimed objects. Protocol or server changes. Hiding or rewording E prompts.

Verify.

- `npm test`, `npm run typecheck`. Unit tests for `gAction`: each kind of grab; the kind's extra off; hands full; a stack on your head; the card on the crystal; an empty crate; a toy someone else holds; a body nearer than the toy, and the reverse.
- Extend the existing verify features. `throwables`: the line on the ball and on the crate, at the campfire with the ball showing both this line and the station prompt, and a screenshot of that; the held lines while holding; the line gone once B holds the ball. `grab`: the card line, the held lines, the crystal wording, and no line with the extra off. `throw-players`: the line names the teammate, and no toy lines while a stack is on your head. `controls-hint`: the held lines show after every hint has been used.

      node .claude/skills/verify/scripts/verify.mjs throwables --gpu
      node .claude/skills/verify/scripts/verify.mjs grab
      node .claude/skills/verify/scripts/verify.mjs throw-players
      node .claude/skills/verify/scripts/verify.mjs controls-hint

Traps.

- `verify.mjs` compares the station prompt's text exactly (for example "Press E: Set the context"). The G line needs its own element and its own data attribute, such as `data-grab-hint`, never a second line inside `[data-station-prompt]`.
- The campfire ball rests inside the station's radius, so both prompts are on screen at once. `StationPrompt` warns that a taller box would cover the flag's preview card (line 100), and the hover preview starts just below the crosshair (`hover-preview.css`, `top: calc(50% + 28px)`). Place the G line where it overlaps neither, nor the command bar; just above the crosshair is one such place.
- The client does not know that another player is busy or in the grab grace; only the server refuses. The line may show for a teammate who cannot be grabbed right now. Accept it: a new wire field is out of scope.
- A dev hook for verify is fine, in dev builds only (`import.meta.env.DEV`).
