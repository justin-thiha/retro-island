# Controls hint

Backend: either. Passes on SwiftShader and on Metal (`--gpu`).

A first-time player sees a small panel in the bottom-left corner listing walk (WASD or arrows), interact (E), board (Tab), switch view (V) and help (?). Each line hides once that input has been used, and the used inputs are remembered in this browser's local storage under `retro-island.controls-used`, so the hint does not come back after a reload. "Show hints again" in the help panel brings every line back (`help.md`). A key counts only when it would act: walk, interact and V only while the pointer is locked, Tab in any mode but typing, and nothing typed into a field. The help line goes when the help panel opens, by key or by button. E is only recorded here; interact belongs to a later ticket, and Tab opens the board (`board-shell.md`).

## Sub-features

- `hide-on-use` pressing a key from a line hides that line.
- `remember` used lines stay hidden after a reload.
- `all-used` once all five are used the panel disappears.
- `held` (T120) with all five used, holding the ball still shows "Click: throw" and "G: put down", every time, and the stored value does not change.
- `typing-ignored` keys typed into a field never count (covered by the Vitest suite).
- `blocked-storage` with storage blocked the hint still renders and simply forgets (covered by the Vitest suite).

## How to get to it (user POV)

- Open the app in a fresh browser profile. The panel shows five lines.
- Click the canvas, press E, reload, click again, then press an arrow key, V, Tab and `?`.

## Driving it with verify.mjs

Preconditions:

- No instance needed; the script launches its own in a fresh browser context, so storage starts empty.

- **Launch and doctor.** Run `node .claude/skills/verify/scripts/verify.mjs controls-hint`.
- **Fresh.** It focuses the canvas, lists `[data-control]` lines and saves `fresh.png`.
- **Use E.** It walks into the fire's radius, presses `KeyE`, sees the board open, closes it and lists the lines again: the walk and interact lines are gone.
- **Reload.** It reloads, lists the lines and reads the stored value.
- **Use the rest.** It clicks the canvas again, presses `ArrowLeft`, `KeyV`, `Tab` and `Shift+Slash`, lists the lines and saves `all-used.png`.
- **Hold the ball.** It closes the help and the board, walks to the ball, then twice presses `KeyG` to pick it up (`held.png`, `held-again.png`) and again to put it down.
- **Proof.** It asserts the fresh page shows walk, interact, board, view and help; after E it shows walk, board, view and help; after the reload it still shows those four; after the rest it shows nothing; with the ball held only `throw-held` and `put-down`; and no page errors occurred.

## Gotchas

- The click that takes pointer lock is a pointer event, not a key, so it does not count as using any control. Without that click, walk, E and V do not count, because they would not act.
- Tab opens the board (see `board-shell.md`), which releases pointer lock and holds the player still. Press Escape to close it, then click the canvas to lock again before sending more movement keys.
