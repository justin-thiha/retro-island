/poteto-mode Build ticket T116 (Touch controls on the island) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`, with benchmark-checklist for every number.
Architect: no. No contract change: touch produces the same moves and events the keyboard does.
Branch: `t116-touch-island` off `main`, after T113, T114 and T58.
Read first: `CLAUDE.md`, `tickets.md` sections T116, T58, T76 and T109 and the Release 4 gates table, `docs/open-decisions.md` D17 and D24, `art/phone/phone.json` and its renders (T113), then `src/app/controls.ts` (`ALL_CONTROLS`, `helpLines`, `countsAsUse`), `src/app/inputMode.ts`, `src/app/useInputMode.ts`, `src/world/player/Player.tsx` (the key map at line 30 and its listeners), `src/world/camera/CameraRig.tsx` (look from `movementX`/`movementY`), `src/world/camera/FirstPersonArms.tsx`, `src/app/HelpPanel.tsx`, `src/app/ControlsHint.tsx` and `src/app/StationPrompt.tsx`.

Context. On a laptop the island needs pointer lock, WASD and a mouse. A phone has none of them. After T114 a phone player can open the island from the board, and today they would see it and be unable to move. Gate P1 applies.

Data shape.

```ts
// src/app/controls.ts
export interface ControlLine {
  // ...as today
  /** What a touch player does for this control. Required: a test fails on any control without it. */
  readonly touch: string; // e.g. 'the joystick', 'the jump button', 'tap the theme'
}

// src/app/touch.ts, pure
export interface Stick { readonly x: number; readonly y: number; readonly run: boolean } // unit disc; run past phone.json's runAt
export function stickFrom(origin: Vec2, at: Vec2, radius: number, deadZone: number, runAt: number): Stick;
export function lookDelta(prev: Vec2, at: Vec2, sensitivity: number): Vec2; // the same units CameraRig gets from movementX/Y
```

Input mode. `inputMode.ts` gains a touch state for explore without a lock: `{ mode: 'explore'; locked: false; touch: true }` or a separate `pointer: 'mouse' | 'touch'` field, whichever keeps `movementEnabled` and `holdsPointerLock` honest. Touch explore moves without a lock; it never requests one. Typing and board modes behave as they do with a mouse.

The overlay. `src/app/TouchControls.tsx`, mounted inside T59's `IslandView` only when the device has a coarse primary pointer. It reads `art/phone/phone.json` for anchors, sizes and offsets per orientation (import the JSON; do not copy numbers), and draws the joystick, the look area and the buttons. Each button dispatches the same action its key does: feed `Player.tsx` and `CameraRig.tsx` through one small input source (a store slice or the existing key map's state) rather than synthesising `KeyboardEvent`s. Multi-touch by `pointerId`: one pointer owns the stick, another owns look, buttons take their own.

Quality. Opening the island on a phone starts on Low (D17); Auto steps down from there, and its last step returns the player to Board only rather than offering it.

Files. `src/app/controls.ts` and its test, a new `src/app/touch.ts` and test, `src/app/inputMode.ts` and test, `src/app/useInputMode.ts`, `src/app/TouchControls.tsx` and its stylesheet, `src/world/player/Player.tsx`, `src/world/camera/CameraRig.tsx`, `src/app/HelpPanel.tsx` (show `touch` on a coarse pointer), `src/app/ControlsHint.tsx` (touch wording), `src/app/quality.ts` (phone island starts on Low), and a new verify feature.

Out of scope. Climbing (T109 adds its own touch binding, forced by the test). Gyroscope look. Haptics. Tablets get the same overlay only if they have a coarse primary pointer; no tablet-specific layout.

Verify.

1. `npm test`, `npm run typecheck`, `npm run build`. Unit tests: `stickFrom` at centre, inside the dead zone, at the edge (run), and beyond it (clamped); `lookDelta` matches `CameraRig`'s mouse units for the same pixels; a registry test that every `ALL_CONTROLS` entry has a non-empty `touch`; input mode transitions for touch explore, typing from touch, and board from touch.
2. Add a `touch-island` feature in a `devices['iPhone 13']` landscape context with `?quality=low`. Use CDP `Input.dispatchTouchEvent` for multi-touch (Playwright's `tap` is single-touch). Walk to every stop by the stick and assert positions within the existing walkers' tolerance; drag look and assert yaw changes; jump while walking; open each station by the interact button and assert the board opens at that stop; drop and take back a pebble while voting. Capture WebSocket frames and assert the move and vote frames match a keyboard walk's shape.
3. The help panel on the phone lists the touch text for every visible control; on a desktop context it still lists keys.
4. Measure on Low with 11 bots under the phone emulation and a 4x CPU throttle: frame rate and draw calls, before (keyboard on the same viewport) and after (with the overlay). The overlay must add no draw calls to the canvas.
5. Run `verify.mjs touch-island`, `walk-capsule`, `help`, `controls-hint`, `typing-mode` and `two-players`.

Traps.

- `touch-action: none` on the overlay and canvas, or iOS scrolls and zooms the page under the stick.
- iOS fires a delayed `click` after a tap; a button that also listens for `click` acts twice. Use pointer events only.
- Do not request pointer lock on a touch device; Android Chrome grants it and then the look area stops working.
- Look by touch is relative to the drag start, not absolute. Reset the origin when the look pointer lifts, or the camera snaps on the next touch.
- A test that only checks controls exist today lets T109 skip touch. The registry test must fail on a missing `touch` field, not warn.
