/poteto-mode Build ticket T114 (Phones start on Board only) in this repo.

Playbook: Feature with the project playbook `.agents/playbooks/retro-ticket.md`.
Architect: no.
Branch: `t114-phones-board-first` off `main`, after T59.
Read first: `CLAUDE.md`, `tickets.md` sections T114, T58 and T59 and the Release 4 gates table, `docs/open-decisions.md` D17 and D24, T58's `src/app/quality.ts` and build log, T59's lazy `IslandView` boundary in `src/app/App.tsx` and its build log, and `src/app/settings.ts`.

Context. After T59, Board only loads none of the 3D world, and a player can switch tier mid-retro without rejoining. T114 makes Board only the starting tier on a phone and puts the way back to the island on the board itself. Gate P1: this PR merges only once Release 2's gate R1 holds and T113 has committed its pick.

Data shape. One pure helper and one change to how Auto resolves.

```ts
// src/app/device.ts, pure
export interface DeviceSignals {
  readonly coarsePrimary: boolean; // matchMedia('(pointer: coarse)')
  readonly anyFine: boolean;       // matchMedia('(any-pointer: fine)')
  readonly shortSide: number;      // Math.min(screen.width, screen.height), CSS px
}
export function isPhone(s: DeviceSignals): boolean; // coarsePrimary && !anyFine && shortSide < 600
export function readSignals(): DeviceSignals;       // the only DOM read; never called at import
```

Where Auto turns into a starting tier (T58's `quality.ts`), add the phone as an input: on a phone, Auto starts as Board only. Resolution order, first match wins: the `?quality=` link, the stored choice, the last-step-reached flag (loads as Low), then Auto, which is Board only on a phone and High elsewhere. "Open the island" from Board only stores the choice `auto` with a per-device `islandOnPhone` flag (or an equivalent T58 already offers), so a phone that opened the island once opens it again next visit and Auto then steps down as on a laptop.

The board's control. On a phone in Board only, the board header shows one "Open the island" button (`[data-open-island]`), where T113's toggle placed it. It switches tier through T59's switch. Off a phone, the settings panel's tier picker is the only way, as today.

Files. `src/app/device.ts` and its test, `src/app/quality.ts` and its test, `src/app/settings.ts` if the flag lives there, `src/board/Board.tsx` or `src/board/Hud.tsx` (the button), `board.css`, and a new verify feature.

Out of scope. Touch controls on the island (T116). Any board layout change beyond the one button (T115). Tablets: they keep Auto.

Verify.

1. `npm test`, `npm run typecheck`, `npm run build`. Unit tests for `isPhone`: a phone (coarse, no fine, 390), a tablet (coarse, no fine, 820), a touch laptop (coarse primary but a fine pointer too), a desktop (fine, 1440), and the 599/600 boundary. Unit tests for the resolution order, including a `?quality=high` link on a phone and a stored `low` on a phone.
2. Add a `phone-board-first` feature (`.claude/skills/verify/features/phone-board-first.md`, a function in `verify.mjs`, a row in `features/README.md`). Use Playwright's device descriptor (`devices['iPhone 13']` or a 390 by 844 context with `hasTouch: true, isMobile: true`). Assert: after join, the board is up, no `canvas` exists, `WebGLRenderingContext` was never created (wrap `HTMLCanvasElement.prototype.getContext` in an init script and count `webgl`/`webgl2` calls), and no request in the network log matches the 3D chunk or `models/`. Then tap `[data-open-island]`: a WebGL context appears, the player is the same player ID, and a reload opens the island again. Run the same join in a desktop context and assert the island loads as today.
3. Run `verify.mjs phone-board-first`, `settings` and `two-players`.

Traps.

- `matchMedia('(pointer: coarse)')` is true on many touch laptops. The `any-pointer: fine` check is what keeps them on the island; do not drop it.
- Read the signals at boot, not at import: the embed build may be imported before its host page has laid out, and tests import the module in Node.
- Playwright's `isMobile` changes the reported pointer media only with `hasTouch`. Use a device descriptor so all three signals agree.
- Do not count the board's own `canvas-confetti` canvas as WebGL: it uses a 2D context. Count context types, not canvases.
